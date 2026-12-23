"""Sends one error with the real SDK to a local stand-in for the Sentry ingest endpoint."""

import gzip
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest
import sentry_sdk

from app.observability import sentry
from app.observability.error_reporting import report_openai_failure

FLUSH_TIMEOUT_SECONDS = 5
OK_STATUS_CODE = 200
RELEASE = "local-verification"
CREDENTIAL = "fake-key-value-for-tests"
PLAYER_TEXT = "what a player typed"


@pytest.fixture
def ingest():
    envelopes: list[str] = []

    class IngestHandler(BaseHTTPRequestHandler):
        def do_POST(self):
            body = self.rfile.read(int(self.headers["Content-Length"]))
            if self.headers.get("Content-Encoding") == "gzip":
                body = gzip.decompress(body)
            envelopes.append(body.decode("utf-8"))
            self.send_response(OK_STATUS_CODE)
            self.end_headers()

        def log_message(self, message_format, *arguments):
            pass

    server = HTTPServer(("127.0.0.1", 0), IngestHandler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield server.server_port, envelopes
    server.shutdown()


def test_an_error_is_delivered_with_its_release_and_without_secrets_or_local_variables(ingest, mocker, monkeypatch):
    port, envelopes = ingest
    monkeypatch.setenv("SENTRY_RELEASE", RELEASE)
    mocker.patch.object(sentry.settings, "sentry_dsn", f"http://public@127.0.0.1:{port}/1")
    sentry.init_sentry()

    def fail_while_holding_player_text():
        typed_text = PLAYER_TEXT[::-1][::-1]
        raise ValueError(f"Lookup failed for https://api.example.test/v1?key={CREDENTIAL} ({len(typed_text)})")

    try:
        try:
            fail_while_holding_player_text()
        except ValueError as failure:
            report_openai_failure(failure)
        sentry_sdk.flush(timeout=FLUSH_TIMEOUT_SECONDS)
    finally:
        sentry_sdk.get_client().close()
        sentry_sdk.init(dsn="")

    delivered = "".join(envelopes)
    assert "Lookup failed for" in delivered
    assert f'"release":"{RELEASE}"' in delivered
    assert CREDENTIAL not in delivered
    assert '"vars"' not in delivered
