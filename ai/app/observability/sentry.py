import sentry_sdk
from sentry_sdk.integrations.fastapi import FastApiIntegration
from sentry_sdk.integrations.starlette import StarletteIntegration

from app.config import settings
from app.observability.redaction import redact_structure

STRIPPED_EVENT_KEYS = ("user",)
STRIPPED_REQUEST_KEYS = ("headers", "cookies", "query_string", "data", "env")


def scrub_event(event: dict, hint: dict) -> dict:
    """Mask credentials and drop request headers, cookies, query data, bodies, env, and user details."""
    scrubbed = redact_structure(event)
    if isinstance(scrubbed, dict):
        for event_key in STRIPPED_EVENT_KEYS:
            scrubbed.pop(event_key, None)
        request_data = scrubbed.get("request")
        if isinstance(request_data, dict):
            for request_key in STRIPPED_REQUEST_KEYS:
                request_data.pop(request_key, None)
    return scrubbed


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
