import io
import json
import logging
import sys

import pytest
from opentelemetry import trace
from opentelemetry.instrumentation.logging.handler import LoggingHandler
from opentelemetry.sdk.logs import LoggerProvider
from opentelemetry.sdk.logs.export import InMemoryLogRecordExporter, SimpleLogRecordProcessor
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import SimpleSpanProcessor
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter

from app.observability.logging_config import (
    EXCEPTION_MESSAGE_ATTRIBUTE,
    EXCEPTION_STACKTRACE_ATTRIBUTE,
    EXCEPTION_TYPE_ATTRIBUTE,
    JsonLineFormatter,
    RedactingLoggingHandler,
    configure_logging,
    redact_log_record,
)
from app.observability.redaction import REDACTED_VALUE, redact_secrets
from app.observability.request_context import _current_request_id


@pytest.fixture
def restore_logging_state():
    root_logger = logging.getLogger()
    app_logger = logging.getLogger("app")
    original_root_handlers = list(root_logger.handlers)
    original_app_handlers = list(app_logger.handlers)
    try:
        yield
    finally:
        root_logger.handlers = original_root_handlers
        app_logger.handlers = original_app_handlers


def _make_record(message: str = "something happened") -> logging.LogRecord:
    return logging.LogRecord(
        name="app.metadata.service",
        level=logging.INFO,
        pathname=__file__,
        lineno=1,
        msg=message,
        args=(),
        exc_info=None,
    )


def test_formats_a_log_record_as_one_json_line_with_the_core_fields():
    formatted_line = JsonLineFormatter().format(_make_record())
    payload = json.loads(formatted_line)

    assert payload["level"] == "INFO"
    assert payload["logger"] == "app.metadata.service"
    assert payload["message"] == "something happened"
    assert "requestId" not in payload


def test_includes_the_request_id_when_one_is_set_on_the_current_context():
    token = _current_request_id.set("test-request-id")
    try:
        payload = json.loads(JsonLineFormatter().format(_make_record()))
    finally:
        _current_request_id.reset(token)

    assert payload["requestId"] == "test-request-id"


def test_includes_the_trace_and_span_id_when_a_span_is_active():
    exporter = InMemorySpanExporter()
    tracer_provider = TracerProvider()
    tracer_provider.add_span_processor(SimpleSpanProcessor(exporter))
    tracer = tracer_provider.get_tracer("test")

    with tracer.start_as_current_span("test-span") as span:
        expected_trace_id = format(span.get_span_context().trace_id, "032x")
        expected_span_id = format(span.get_span_context().span_id, "016x")
        payload = json.loads(JsonLineFormatter().format(_make_record()))

    assert payload["traceId"] == expected_trace_id
    assert payload["spanId"] == expected_span_id


def test_configure_logging_skips_the_otlp_handler_with_no_endpoint_configured(
    mocker, restore_logging_state
):
    # Snapshot existing handlers because other test imports may have already run configure_logging().
    app_handlers_before = list(logging.getLogger("app").handlers)
    mocker.patch("app.observability.logging_config.settings").otel_exporter_otlp_endpoint = None

    configure_logging()

    assert logging.getLogger("app").handlers == app_handlers_before


def test_configure_logging_attaches_the_otlp_handler_to_app_not_root(
    mocker, restore_logging_state
):
    """Attach the OTLP handler to 'app' rather than root to avoid feedback loops with transport logs."""
    settings_mock = mocker.patch("app.observability.logging_config.settings")
    settings_mock.otel_exporter_otlp_endpoint = "https://otlp-gateway.example.com/otlp"
    mocker.patch(
        "app.observability.logging_config.otlp_headers",
        return_value={"authorization": "Basic abc123"},
    )
    exporter_mock = mocker.patch("app.observability.logging_config.OTLPLogExporter")

    app_handlers_before = list(logging.getLogger("app").handlers)

    configure_logging()

    exporter_mock.assert_called_once_with(
        endpoint="https://otlp-gateway.example.com/otlp/v1/logs",
        headers={"authorization": "Basic abc123"},
    )
    app_handlers_added = [
        handler for handler in logging.getLogger("app").handlers if handler not in app_handlers_before
    ]
    assert len(app_handlers_added) == 1
    assert isinstance(next(iter(app_handlers_added)), RedactingLoggingHandler)
    # Root retains only the stdout handler; OTLP belongs on "app".
    assert len(logging.getLogger().handlers) == 1


FAKE_API_KEY = "fake-key-value-for-tests"
YOUTUBE_URL_TEMPLATE = "https://www.googleapis.com/youtube/v3/videos?part=snippet&id=abc123&key={key}"


def test_redacts_a_credential_query_parameter_and_keeps_the_rest_of_the_url():
    redacted = redact_secrets(YOUTUBE_URL_TEMPLATE.format(key=FAKE_API_KEY))

    assert FAKE_API_KEY not in redacted
    assert redacted == YOUTUBE_URL_TEMPLATE.format(key=REDACTED_VALUE)


@pytest.mark.parametrize("parameter_name", ["key", "api_key", "apikey", "token", "access_token", "client_secret", "password"])
def test_redacts_every_known_credential_parameter_name(parameter_name):
    url = f"https://api.example.test/search?q=hello&{parameter_name}={FAKE_API_KEY}&limit=5"

    redacted = redact_secrets(url)

    assert FAKE_API_KEY not in redacted
    assert "q=hello" in redacted and "limit=5" in redacted


def test_leaves_urls_without_credentials_and_lookalike_parameters_alone():
    url = "https://musicbrainz.org/ws/2/release-group/?query=title&monkey=1&limit=10"

    assert redact_secrets(url) == url


def test_the_json_formatter_redacts_the_message_and_the_exception_text():
    try:
        raise RuntimeError(f"Client error for url {YOUTUBE_URL_TEMPLATE.format(key=FAKE_API_KEY)}")
    except RuntimeError:
        record = _make_record(f"HTTP Request: GET {YOUTUBE_URL_TEMPLATE.format(key=FAKE_API_KEY)}")
        record.exc_info = sys.exc_info()

    formatted_line = JsonLineFormatter().format(record)

    assert FAKE_API_KEY not in formatted_line
    assert REDACTED_VALUE in json.loads(formatted_line)["message"]


def test_redact_log_record_cleans_a_record_that_uses_format_arguments():
    record = _make_record("HTTP Request: GET %s")
    record.args = (YOUTUBE_URL_TEMPLATE.format(key=FAKE_API_KEY),)

    redacted_record = redact_log_record(record)

    assert FAKE_API_KEY not in redacted_record.getMessage()
    assert redacted_record.args == ()


def _make_record_with_exception() -> logging.LogRecord:
    try:
        raise RuntimeError(f"Client error for url {YOUTUBE_URL_TEMPLATE.format(key=FAKE_API_KEY)}")
    except RuntimeError:
        record = _make_record(f"Metadata source fetch failed: {YOUTUBE_URL_TEMPLATE.format(key=FAKE_API_KEY)}")
        record.exc_info = sys.exc_info()
        record.stack_info = f"Stack (most recent call last): GET {YOUTUBE_URL_TEMPLATE.format(key=FAKE_API_KEY)}"
        setattr(record, "request_url", YOUTUBE_URL_TEMPLATE.format(key=FAKE_API_KEY))
    return record


def test_redact_log_record_removes_credentials_from_exception_attributes_and_extras():
    redacted_record = redact_log_record(_make_record_with_exception())

    assert redacted_record.exc_info is None
    assert getattr(redacted_record, EXCEPTION_TYPE_ATTRIBUTE) == "RuntimeError"
    assert FAKE_API_KEY not in getattr(redacted_record, EXCEPTION_MESSAGE_ATTRIBUTE)
    assert FAKE_API_KEY not in getattr(redacted_record, EXCEPTION_STACKTRACE_ATTRIBUTE)
    assert REDACTED_VALUE in getattr(redacted_record, EXCEPTION_STACKTRACE_ATTRIBUTE)
    assert FAKE_API_KEY not in getattr(redacted_record, "request_url")


def test_redact_log_record_keeps_the_original_exception_for_other_handlers():
    original_record = _make_record_with_exception()

    redact_log_record(original_record)

    assert original_record.exc_info is not None
    assert FAKE_API_KEY not in JsonLineFormatter().format(original_record)


def test_redacting_otlp_handler_exports_no_credential_through_logger_pipeline(restore_logging_state):
    exporter = InMemoryLogRecordExporter()
    logger_provider = LoggerProvider()
    logger_provider.add_log_record_processor(SimpleLogRecordProcessor(exporter))
    otlp_handler = RedactingLoggingHandler(level=logging.NOTSET, logger_provider=logger_provider)

    stdout_buffer = io.StringIO()
    stdout_handler = logging.StreamHandler(stdout_buffer)
    stdout_handler.setFormatter(JsonLineFormatter())

    root_logger = logging.getLogger()
    root_logger.handlers = [stdout_handler]
    root_logger.setLevel(logging.INFO)
    app_logger = logging.getLogger("app")
    app_logger.handlers = [otlp_handler]
    app_logger.setLevel(logging.INFO)

    app_logger.handle(_make_record_with_exception())

    exported_records = exporter.get_finished_logs()
    assert len(exported_records) == 1
    exported_entry = next(iter(exported_records)).log_record
    assert FAKE_API_KEY not in str(exported_entry.body)
    assert FAKE_API_KEY not in repr(dict(exported_entry.attributes or {}))
    assert REDACTED_VALUE in str(exported_entry.body)
    assert REDACTED_VALUE in repr(dict(exported_entry.attributes or {}))
    assert FAKE_API_KEY not in stdout_buffer.getvalue()


def test_plain_otlp_handler_would_export_the_credential_without_redaction():
    exporter = InMemoryLogRecordExporter()
    logger_provider = LoggerProvider()
    logger_provider.add_log_record_processor(SimpleLogRecordProcessor(exporter))
    plain_handler = LoggingHandler(level=logging.NOTSET, logger_provider=logger_provider)

    plain_handler.handle(_make_record_with_exception())

    exported_records = exporter.get_finished_logs()
    assert len(exported_records) == 1
    exported_entry = next(iter(exported_records)).log_record
    assert FAKE_API_KEY in repr(dict(exported_entry.attributes or {}))


def test_redact_log_record_cleans_stack_info():
    record = _make_record()
    record.stack_info = f"Stack (most recent call last): GET {YOUTUBE_URL_TEMPLATE.format(key=FAKE_API_KEY)}"

    redacted_record = redact_log_record(record)

    assert FAKE_API_KEY not in redacted_record.stack_info
