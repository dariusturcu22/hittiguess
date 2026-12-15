import copy
import json
import logging
import sys
from datetime import datetime, timezone

from opentelemetry import trace
from opentelemetry.logs import set_logger_provider
from opentelemetry.exporter.otlp.proto.http.log_exporter import OTLPLogExporter
from opentelemetry.instrumentation.logging.handler import LoggingHandler
from opentelemetry.sdk.logs import LoggerProvider
from opentelemetry.sdk.logs.export import BatchLogRecordProcessor
from opentelemetry.sdk.resources import SERVICE_NAME, Resource

from app.config import settings
from app.observability.otlp import otlp_headers
from app.observability.redaction import format_redacted_exception, redact_secrets
from app.observability.request_context import get_current_request_id
from app.observability.tracing import SERVICE_NAME_VALUE

TRACE_ID_HEX_DIGITS = "032x"
SPAN_ID_HEX_DIGITS = "016x"
OTLP_LOGS_PATH = "/v1/logs"
EXCEPTION_TYPE_ATTRIBUTE = "exception.type"
EXCEPTION_MESSAGE_ATTRIBUTE = "exception.message"
EXCEPTION_STACKTRACE_ATTRIBUTE = "exception.stacktrace"

STANDARD_LOG_RECORD_ATTRIBUTES = frozenset(
    vars(logging.LogRecord("", 0, "", 0, "", (), None)).keys()
) | {
    EXCEPTION_TYPE_ATTRIBUTE,
    EXCEPTION_MESSAGE_ATTRIBUTE,
    EXCEPTION_STACKTRACE_ATTRIBUTE,
    "message",
    "asctime",
}


def redact_log_record(record: logging.LogRecord) -> logging.LogRecord:
    """Return a copy of record with credentials scrubbed for handlers outside JsonLineFormatter.

    The copy carries exception details as redacted attributes so the original record keeps its
    exception for other handlers such as stdout JSON logging.
    """
    redacted_record = copy.copy(record)
    redacted_record.msg = redact_secrets(record.getMessage())
    redacted_record.args = ()
    if record.stack_info:
        redacted_record.stack_info = redact_secrets(record.stack_info)
    if record.exc_info:
        exception_type, exception_value, exception_traceback = record.exc_info
        if exception_type is not None:
            setattr(redacted_record, EXCEPTION_TYPE_ATTRIBUTE, exception_type.__name__)
        if exception_value is not None:
            setattr(redacted_record, EXCEPTION_MESSAGE_ATTRIBUTE, redact_secrets(str(exception_value)))
        setattr(
            redacted_record,
            EXCEPTION_STACKTRACE_ATTRIBUTE,
            format_redacted_exception(exception_type, exception_value, exception_traceback),
        )
        redacted_record.exc_info = None
        redacted_record.exc_text = None

    for attribute_name, attribute_value in list(vars(redacted_record).items()):
        if attribute_name not in STANDARD_LOG_RECORD_ATTRIBUTES and isinstance(attribute_value, str):
            setattr(redacted_record, attribute_name, redact_secrets(attribute_value))

    return redacted_record


class RedactingLoggingHandler(LoggingHandler):
    """OpenTelemetry LoggingHandler that exports redacted copies of each LogRecord."""

    def emit(self, record: logging.LogRecord) -> None:
        super().emit(redact_log_record(record))


class JsonLineFormatter(logging.Formatter):
    """Format log records as single-line JSON with request and trace correlation ids."""

    def format(self, record: logging.LogRecord) -> str:
        log_entry: dict[str, str] = {
            "timestamp": datetime.fromtimestamp(record.created, tz=timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": redact_secrets(record.getMessage()),
        }

        request_id = get_current_request_id()
        if request_id is not None:
            log_entry["requestId"] = request_id

        span_context = trace.get_current_span().get_span_context()
        if span_context.is_valid:
            log_entry["traceId"] = format(span_context.trace_id, TRACE_ID_HEX_DIGITS)
            log_entry["spanId"] = format(span_context.span_id, SPAN_ID_HEX_DIGITS)

        if record.exc_info:
            log_entry["exception"] = redact_secrets(self.formatException(record.exc_info))

        return json.dumps(log_entry)


def configure_logging(level: int = logging.INFO) -> None:
    """Configure JSON stdout logging and optional OTLP log export on the 'app' logger."""
    stdout_handler = logging.StreamHandler(sys.stdout)
    stdout_handler.setFormatter(JsonLineFormatter())

    root_logger = logging.getLogger()
    root_logger.handlers = [stdout_handler]
    root_logger.setLevel(level)

    if settings.otel_exporter_otlp_endpoint:
        resource = Resource.create({SERVICE_NAME: SERVICE_NAME_VALUE})
        logger_provider = LoggerProvider(resource=resource)
        set_logger_provider(logger_provider)

        exporter = OTLPLogExporter(
            endpoint=f"{settings.otel_exporter_otlp_endpoint}{OTLP_LOGS_PATH}",
            headers=otlp_headers(),
        )
        logger_provider.add_log_record_processor(BatchLogRecordProcessor(exporter))

        # Attach to "app" rather than root to avoid exporting the OTLP exporter's own urllib3 logs.
        otlp_handler = RedactingLoggingHandler(level=logging.NOTSET, logger_provider=logger_provider)
        logging.getLogger("app").addHandler(otlp_handler)
