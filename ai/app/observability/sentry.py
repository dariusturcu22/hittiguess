import sentry_sdk
from sentry_sdk.integrations.fastapi import FastApiIntegration
from sentry_sdk.integrations.starlette import StarletteIntegration

from app.config import settings
from app.observability.redaction import redact_structure

STRIPPED_EVENT_KEYS = ("user",)
STRIPPED_REQUEST_KEYS = ("headers", "cookies", "query_string", "data", "env")
COLLECTION_OFF = {"mode": "off"}
AI_CONTENT_OFF = {"inputs": False, "outputs": False}
# The SDK collects all of these by default. Each can hold what a player typed or who the player is.
PRIVATE_DATA_COLLECTION = {
    "user_info": False,
    "cookies": COLLECTION_OFF,
    "http_headers": {"request": COLLECTION_OFF},
    "http_bodies": [],
    "url_query_params": COLLECTION_OFF,
    "graphql": {"document": False, "variables": False},
    "gen_ai": AI_CONTENT_OFF,
    "mcp": AI_CONTENT_OFF,
    "database_query_data": False,
    "queues": False,
    "stack_frame_variables": False,
}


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


def scrub_span(span: dict, hint: dict) -> dict:
    """Mask credentials in the name and the attributes of a performance span."""
    return redact_structure(span)


def init_sentry() -> None:
    """Initialize Sentry when a DSN is configured; otherwise leave capture calls as no-ops."""
    if not settings.sentry_dsn:
        return

    sentry_sdk.init(
        dsn=settings.sentry_dsn,
        environment=settings.sentry_environment,
        integrations=[StarletteIntegration(), FastApiIntegration()],
        traces_sample_rate=settings.sentry_traces_sample_rate,
        data_collection=PRIVATE_DATA_COLLECTION,
        max_request_body_size="never",
        before_send=scrub_event,
        before_send_span=scrub_span,
    )
