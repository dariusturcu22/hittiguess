"""Pooled access to the core Postgres database, shared by every caller in the process."""

import logging
import threading
import time
from collections import defaultdict
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from typing import NamedTuple
from urllib.parse import parse_qs, urlparse

import pg8000.native
from pgvector.pg8000 import register_vector

from app.config import settings

logger = logging.getLogger(__name__)

DEFAULT_POSTGRES_PORT = 5432
SSL_MODE_QUERY_PARAMETER = "sslmode"
TLS_REQUIRING_SSL_MODES = frozenset({"require", "verify-ca", "verify-full"})

QUERY_TIMEOUT_SECONDS = 30.0
MAXIMUM_CONNECTIONS_IN_USE = 5
# Shorter than the idle cut-offs of the database host and the network path to it.
MAXIMUM_IDLE_SECONDS = 180.0
UNAVAILABLE_RETRY_SECONDS = 30.0
PING_SQL = "SELECT 1"


class CoreDbUnavailable(Exception):
    """No connection was handed out, because of a recent connection failure or a full pool."""


class _IdleConnection(NamedTuple):
    connection: pg8000.native.Connection
    idle_since: float


def _parse_database_url(database_url: str) -> dict[str, object]:
    parsed_url = urlparse(database_url)
    connection_parameters: dict[str, object] = {
        "user": parsed_url.username,
        "password": parsed_url.password,
        "host": parsed_url.hostname,
        "port": parsed_url.port or DEFAULT_POSTGRES_PORT,
        "database": parsed_url.path.lstrip("/"),
    }
    ssl_modes = parse_qs(parsed_url.query).get(SSL_MODE_QUERY_PARAMETER, [])
    if any(ssl_mode in TLS_REQUIRING_SSL_MODES for ssl_mode in ssl_modes):
        connection_parameters["ssl_context"] = True
    return connection_parameters


def _close_quietly(connection: pg8000.native.Connection) -> None:
    try:
        connection.close()
    except Exception:
        pass


def _answers_ping(connection: pg8000.native.Connection) -> bool:
    try:
        connection.run(PING_SQL)
    except Exception:
        return False
    return True


def _open_connection(timeout_seconds: float) -> pg8000.native.Connection:
    """Open a pg8000 connection to Postgres with pgvector registered."""
    connection = pg8000.native.Connection(**_parse_database_url(settings.database_url), timeout=timeout_seconds)
    try:
        register_vector(connection)
    except Exception:
        _close_quietly(connection)
        raise
    return connection


class CoreDbClient:
    """A bounded connection pool with one outage backoff for every caller.

    Only a failure to open a connection starts the backoff; a failed statement only
    discards its connection. Idle connections are kept per socket timeout.
    """

    def __init__(
        self,
        connect: Callable[[float], pg8000.native.Connection] = _open_connection,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._connect = connect
        self._clock = clock
        self._lock = threading.Lock()
        self._free_slots = threading.BoundedSemaphore(MAXIMUM_CONNECTIONS_IN_USE)
        self._idle_by_timeout: defaultdict[float, list[_IdleConnection]] = defaultdict(list)
        self._unavailable_until: float | None = None

    @contextmanager
    def connection(self, timeout_seconds: float = QUERY_TIMEOUT_SECONDS) -> Iterator[pg8000.native.Connection]:
        """Lend one connection. It returns to the pool after success and is closed after an error,
        which also rolls back an open transaction."""
        self._refuse_during_backoff()
        if not self._free_slots.acquire(timeout=timeout_seconds):
            raise CoreDbUnavailable("Every database connection is in use")
        try:
            # The database can become unreachable while this caller waits for a slot.
            self._refuse_during_backoff()
            connection = self._reuse_idle(timeout_seconds) or self._open(timeout_seconds)
            try:
                yield connection
            except BaseException:
                _close_quietly(connection)
                raise
            with self._lock:
                self._idle_by_timeout[timeout_seconds].append(_IdleConnection(connection, self._clock()))
        finally:
            self._free_slots.release()

    def close(self) -> None:
        """Close the idle connections and forget an earlier outage."""
        with self._lock:
            idle_connections = [idle for stack in self._idle_by_timeout.values() for idle in stack]
            self._idle_by_timeout.clear()
            self._unavailable_until = None
        for idle in idle_connections:
            _close_quietly(idle.connection)

    def _refuse_during_backoff(self) -> None:
        if self._unavailable_until is not None and self._clock() < self._unavailable_until:
            raise CoreDbUnavailable("The database was unreachable a moment ago")

    def _take_idle(self, timeout_seconds: float) -> _IdleConnection | None:
        with self._lock:
            stack = self._idle_by_timeout[timeout_seconds]
            return stack.pop() if stack else None

    def _reuse_idle(self, timeout_seconds: float) -> pg8000.native.Connection | None:
        while idle := self._take_idle(timeout_seconds):
            if self._clock() - idle.idle_since < MAXIMUM_IDLE_SECONDS and _answers_ping(idle.connection):
                return idle.connection
            _close_quietly(idle.connection)
        return None

    def _open(self, timeout_seconds: float) -> pg8000.native.Connection:
        try:
            return self._connect(timeout_seconds)
        except Exception as connection_error:
            self._unavailable_until = self._clock() + UNAVAILABLE_RETRY_SECONDS
            logger.warning(
                "The core database is unreachable, skipping it for %s seconds: %s",
                UNAVAILABLE_RETRY_SECONDS,
                type(connection_error).__name__,
            )
            raise


core_db_client = CoreDbClient()
