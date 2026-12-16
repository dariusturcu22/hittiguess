import logging

import httpx
import pytest

from app.metadata.sources import mediawiki_auth

API_URL = "https://wiki.example.org/w/api.php"
BOT_USERNAME = "test-bot"
BOT_PASSWORD = "test-bot-password"


def _token_response() -> httpx.Response:
    return httpx.Response(200, json={"query": {"tokens": {"logintoken": "token"}}})


def _wiki_with_login_result(login_result: str):
    def handle(request: httpx.Request) -> httpx.Response:
        if request.method == "GET":
            return _token_response()
        return httpx.Response(200, json={"login": {"result": login_result}})

    return handle


def _wiki_that_is_unreachable(request: httpx.Request) -> httpx.Response:
    raise httpx.ConnectError("connection refused", request=request)


@pytest.fixture
def created_clients(monkeypatch):
    clients: list[httpx.Client] = []
    handlers: list = []
    real_client = httpx.Client

    def build_client(**options):
        client = real_client(transport=httpx.MockTransport(handlers[-1]), **options)
        clients.append(client)
        return client

    monkeypatch.setattr(mediawiki_auth.httpx, "Client", build_client)
    return clients, handlers


@pytest.mark.parametrize("handler", [_wiki_with_login_result("Failed"), _wiki_that_is_unreachable])
def test_failed_sign_in_closes_the_client_and_logs(created_clients, caplog, handler):
    clients, handlers = created_clients
    handlers.append(handler)

    with caplog.at_level(logging.WARNING, logger=mediawiki_auth.__name__):
        result = mediawiki_auth.build_authenticated_client(API_URL, BOT_USERNAME, BOT_PASSWORD)

    assert result is None
    assert [client.is_closed for client in clients] == [True]
    assert API_URL in caplog.text
    assert BOT_PASSWORD not in caplog.text


def test_successful_sign_in_returns_an_open_client(created_clients):
    clients, handlers = created_clients
    handlers.append(_wiki_with_login_result("Success"))

    result = mediawiki_auth.build_authenticated_client(API_URL, BOT_USERNAME, BOT_PASSWORD)

    assert [result] == clients
    assert not result.is_closed
    result.close()
