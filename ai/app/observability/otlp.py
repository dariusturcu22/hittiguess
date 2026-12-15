from opentelemetry.util.re import parse_env_headers

from app.config import settings


def otlp_headers() -> dict[str, str] | None:
    """Parse otel_exporter_otlp_headers from Settings using the OpenTelemetry SDK parser."""
    if not settings.otel_exporter_otlp_headers:
        return None
    return parse_env_headers(settings.otel_exporter_otlp_headers)
