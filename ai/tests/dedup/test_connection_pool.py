import logging
import threading
from concurrent.futures import ThreadPoolExecutor

import pytest

from app.dedup import database, repository
from app.dedup.database import (
    MAXIMUM_CONNECTIONS_IN_USE,
    MAXIMUM_IDLE_SECONDS,
    PING_SQL,
    UNAVAILABLE_RETRY_SECONDS,
    CoreDbClient,
    CoreDbUnavailable,
)
from app.metadata.sources.pace_state import STAGE_MUSICBRAINZ, PaceStateStore, PaceStoreUnavailable
from app.usage import recorder

CLOCK_START_SECONDS = 1000.0
INTERVAL_SECONDS = 1.0
SHORT_TIMEOUT_SECONDS = 0.01
OTHER_TIMEOUT_SECONDS = 2.0
CONCURRENT_CALLERS = 20
CALLER_HOLD_SECONDS = 0.01
STATEMENT = "SELECT now()"


class FakeConnection:
    def __init__(self):
        self.statements: list[str] = []
        self.closed = False
        self.dead = False

    def run(self, sql, **parameters):
        if self.dead:
            raise ConnectionResetError("gone")
        self.statements.append(sql)
        return []

    def close(self):
        self.closed = True


class FakeConnector:
    def __init__(self, error=None):
        self.error = error
        self.attempts = 0
        self.connections: list[FakeConnection] = []

    def __call__(self, timeout_seconds):
        self.attempts += 1
        if self.error is not None:
            raise self.error
        connection = FakeConnection()
        self.connections.append(connection)
        return connection


class FakeClock:
    def __init__(self):
        self.now = CLOCK_START_SECONDS

    def __call__(self):
        return self.now


def _use(client, **options):
    with client.connection(**options) as connection:
        connection.run(STATEMENT)
    return connection


def test_consecutive_callers_share_one_connection():
    connector = FakeConnector()
    client = CoreDbClient(connect=connector)

    first_connection = _use(client)
    second_connection = _use(client)

    assert first_connection is second_connection
    assert connector.attempts == 1
    assert not first_connection.closed
    assert first_connection.statements == [STATEMENT, PING_SQL, STATEMENT]


def test_a_dead_idle_connection_is_replaced_without_a_backoff():
    connector = FakeConnector()
    client = CoreDbClient(connect=connector)
    first_connection = _use(client)
    first_connection.dead = True

    second_connection = _use(client)

    assert second_connection is not first_connection
    assert first_connection.closed
    assert connector.attempts == 2


def test_a_connection_idle_for_too_long_is_replaced():
    connector = FakeConnector()
    clock = FakeClock()
    client = CoreDbClient(connect=connector, clock=clock)
    first_connection = _use(client)

    clock.now += MAXIMUM_IDLE_SECONDS
    second_connection = _use(client)

    assert second_connection is not first_connection
    assert first_connection.closed


def test_a_failed_use_closes_the_connection_and_leaves_the_database_available():
    connector = FakeConnector()
    client = CoreDbClient(connect=connector)

    with pytest.raises(ValueError), client.connection() as failed_connection:
        raise ValueError("statement failed")

    assert failed_connection.closed
    assert _use(client) is not failed_connection


def test_each_socket_timeout_has_its_own_connections():
    client = CoreDbClient(connect=FakeConnector())

    assert _use(client) is not _use(client, timeout_seconds=OTHER_TIMEOUT_SECONDS)


def test_a_full_pool_refuses_a_caller_without_starting_a_backoff():
    connector = FakeConnector()
    client = CoreDbClient(connect=connector)
    held_connections = [client.connection() for unused_slot in range(MAXIMUM_CONNECTIONS_IN_USE)]
    for held_connection in held_connections:
        held_connection.__enter__()

    with pytest.raises(CoreDbUnavailable):
        _use(client, timeout_seconds=SHORT_TIMEOUT_SECONDS)

    for held_connection in held_connections:
        held_connection.__exit__(None, None, None)
    _use(client)
    assert connector.attempts == MAXIMUM_CONNECTIONS_IN_USE


def test_concurrent_callers_never_open_more_than_the_maximum():
    connector = FakeConnector()
    client = CoreDbClient(connect=connector)
    pause = threading.Event()

    def hold_briefly(unused_caller):
        with client.connection():
            pause.wait(CALLER_HOLD_SECONDS)

    with ThreadPoolExecutor(max_workers=CONCURRENT_CALLERS) as callers:
        list(callers.map(hold_briefly, range(CONCURRENT_CALLERS)))

    assert connector.attempts <= MAXIMUM_CONNECTIONS_IN_USE


def test_a_connection_failure_skips_the_database_until_the_retry_window_ends(caplog):
    connector = FakeConnector(error=ConnectionRefusedError("password=secret-value"))
    clock = FakeClock()
    client = CoreDbClient(connect=connector, clock=clock)

    with caplog.at_level(logging.WARNING), pytest.raises(ConnectionRefusedError):
        _use(client)
    with pytest.raises(CoreDbUnavailable):
        _use(client)
    assert connector.attempts == 1

    clock.now += UNAVAILABLE_RETRY_SECONDS
    connector.error = None
    _use(client)

    assert connector.attempts == 2
    assert "ConnectionRefusedError" in caplog.text
    assert "secret-value" not in caplog.text


def test_dedup_usage_and_pacing_share_one_outage_backoff(monkeypatch):
    connector = FakeConnector(error=ConnectionRefusedError("down"))
    monkeypatch.setattr(database.core_db_client, "_connect", connector)

    with pytest.raises(ConnectionRefusedError):
        repository.find_best_verified_match([0.1])
    with pytest.raises(CoreDbUnavailable):
        recorder.persist_usage(recorder.UsageIncrement(None, recorder.PROVIDER_OPENAI, recorder.OPERATION_EMBEDDINGS))
    with pytest.raises(PaceStoreUnavailable):
        PaceStateStore().reserve_slot(STAGE_MUSICBRAINZ, INTERVAL_SECONDS, None)

    assert connector.attempts == 1


def test_closing_the_client_closes_idle_connections_and_forgets_an_outage():
    connector = FakeConnector()
    client = CoreDbClient(connect=connector)
    connection = _use(client)

    client.close()

    assert connection.closed
    assert _use(client) is not connection
