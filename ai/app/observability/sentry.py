import sentry_sdk
from sentry_sdk.integrations.fastapi import FastApiIntegration
from sentry_sdk.integrations.starlette import StarletteIntegration

from app.config import settings
from app.observability.redaction import redact_structure


def scrub_event(event: dict, hint: dict) -> dict:
    """Mask credentials in every string of an outgoing event: exception text, stack frames, breadcrumbs, and request data."""
    return redact_structure(event)


def init_sentry() -> None:
    """Initialize Sentry when a DSN is configured; otherwise leave capture calls as no-ops."""
    if not settings.sentry_dsn:
        return

    sentry_sdk.init(
        dsn=settings.sentry_dsn,
        integrations=[StarletteIntegration(), FastApiIntegration()],
        traces_sample_rate=settings.sentry_traces_sample_rate,
        # Stack variables and request bodies can hold what a player typed.
        include_local_variables=False,
        max_request_body_size="never",
        before_send=scrub_event,
        before_send_transaction=scrub_event,
    )
