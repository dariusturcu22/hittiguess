import json
import logging
import re
import sys
from datetime import datetime, timezone

from opentelemetry import trace
from opentelemetry._logs import set_logger_provider
from opentelemetry.exporter.otlp.proto.http._log_exporter import OTLPLogExporter
from opentelemetry.instrumentation.logging.handler import LoggingHandler
from opentelemetry.sdk._logs import LoggerProvider
from opentelemetry.sdk._logs.export import BatchLogRecordProcessor
from opentelemetry.sdk.resources import SERVICE_NAME, Resource

from app.config import settings
from app.observability.otlp import otlp_headers
from app.observability.request_context import get_current_request_id
from app.observability.tracing import SERVICE_NAME_VALUE

TRACE_ID_HEX_DIGITS = "032x"
SPAN_ID_HEX_DIGITS = "016x"
OTLP_LOGS_PATH = "/v1/logs"
REDACTED_VALUE = "REDACTED"
SECRET_QUERY_PARAMETER_NAMES = (
    "key",
    "api_key",
    "apikey",
    "token",
    "access_token",
    "client_secret",
    "consumer_secret",
    "password",
)
SECRET_QUERY_PARAMETER_PATTERN = re.compile(
    r"(?P<prefix>[?&](?:" + "|".join(SECRET_QUERY_PARAMETER_NAMES) + r")=)[^&\s\"')]+",
    re.IGNORECASE,
)


def redact_secrets(text: str) -> str:
    """Mask credential-bearing query parameters in log output."""
    return SECRET_QUERY_PARAMETER_PATTERN.sub(rf"\g<prefix>{REDACTED_VALUE}", text)


class SecretRedactionFilter(logging.Filter):
    """Applies redact_secrets to a record's message for handlers that do not go
    through JsonLineFormatter."""

    def filter(self, record: logging.LogRecord) -> bool:
        record.msg = redact_secrets(record.getMessage())
        record.args = ()
        return True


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
        otlp_handler = LoggingHandler(level=logging.NOTSET, logger_provider=logger_provider)
        otlp_handler.addFilter(SecretRedactionFilter())
        logging.getLogger("app").addHandler(otlp_handler)
