from fastapi import FastAPI
from opentelemetry import trace
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
from opentelemetry.sdk.resources import SERVICE_NAME, Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor

from app.config import settings
from app.observability.otlp import otlp_headers

SERVICE_NAME_VALUE = "ai-service"
OTLP_TRACES_PATH = "/v1/traces"


def setup_tracing(app: FastAPI) -> None:
    """Install a TracerProvider, instrument FastAPI, and attach OTLP span export when configured."""
    resource = Resource.create({SERVICE_NAME: SERVICE_NAME_VALUE})
    tracer_provider = TracerProvider(resource=resource)

    if settings.otel_exporter_otlp_endpoint:
        exporter = OTLPSpanExporter(
            endpoint=f"{settings.otel_exporter_otlp_endpoint}{OTLP_TRACES_PATH}",
            headers=otlp_headers(),
        )
        tracer_provider.add_span_processor(BatchSpanProcessor(exporter))

    trace.set_tracer_provider(tracer_provider)
    FastAPIInstrumentor.instrument_app(app)
