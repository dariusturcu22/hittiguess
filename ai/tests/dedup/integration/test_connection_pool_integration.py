import pg8000.native
import pytest

from app.dedup.database import _parse_database_url, core_db_client

BACKEND_ID_QUERY = "SELECT pg_backend_pid()"


def _backend_id(connection):
    ((backend_id,),) = connection.run(BACKEND_ID_QUERY)
    return backend_id


def _pooled_backend_id():
    with core_db_client.connection() as connection:
        return _backend_id(connection)


def test_consecutive_callers_reuse_one_server_session():
    assert _pooled_backend_id() == _pooled_backend_id()


def test_a_session_the_server_ended_is_replaced(postgres_connection_url):
    first_backend_id = _pooled_backend_id()
    administrator = pg8000.native.Connection(**_parse_database_url(postgres_connection_url))
    try:
        administrator.run("SELECT pg_terminate_backend(:backend_id, 5000)", backend_id=first_backend_id)
    finally:
        administrator.close()

    assert _pooled_backend_id() != first_backend_id


def test_an_error_inside_a_transaction_rolls_it_back():
    with pytest.raises(RuntimeError), core_db_client.connection() as connection:
        connection.run("BEGIN")
        connection.run("INSERT INTO songs (title, release_year) VALUES ('Rolled back', 2000)")
        raise RuntimeError("stop before commit")

    with core_db_client.connection() as connection:
        assert connection.run("SELECT count(*) FROM songs") == [[0]]
