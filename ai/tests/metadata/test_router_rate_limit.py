from unittest.mock import patch

from fastapi.testclient import TestClient

from app.auth import INTERNAL_API_KEY_HEADER
from app.config import settings
from app.main import app
from app.metadata.schemas import MetadataResolveResponse, SongMetadataResult
from app.rate_limit import REQUEST_WINDOW_SECONDS, SlidingWindowRateLimiter

AUTHENTICATED_REQUESTS_IN_ONE_WINDOW = 100
UNAUTHENTICATED_REQUESTS = 40
SMALL_FAST_TIER_LIMIT = 3
INVALID_INTERNAL_API_KEY = "invalid-internal-key"
SUCCESS_STATUS_CODE = 200
UNAUTHORIZED_STATUS_CODE = 401
TOO_MANY_REQUESTS_STATUS_CODE = 429
FAST_TIER_BODY = {"title": "Test Song", "main_artists": ["Test Artist"]}


def _fake_resolve_response():
    return MetadataResolveResponse(
        status="SUCCESS",
        model=settings.deepinfra_model,
        content=SongMetadataResult(
            title="Test Song",
            artist="Test Artist",
            release_year=1999,
            color="8B5CF6",
            confidence="high",
            source="MusicBrainz",
            reasoning="Matched exactly.",
        ),
    )


def _post_resolve(client: TestClient, api_key: str) -> int:
    response = client.post(
        "/metadata/resolve",
        json={"youtube_url": "https://youtube.com/watch?v=test"},
        headers={INTERNAL_API_KEY_HEADER: api_key},
    )
    return response.status_code


def test_the_internal_caller_is_not_limited_per_address_on_resolve():
    with patch("app.metadata.router.resolve_metadata", return_value=_fake_resolve_response()):
        with TestClient(app) as client:
            statuses = [
                _post_resolve(client, settings.internal_service_api_key)
                for _ in range(AUTHENTICATED_REQUESTS_IN_ONE_WINDOW)
            ]

    assert set(statuses) == {SUCCESS_STATUS_CODE}


def test_requests_with_a_wrong_key_are_rejected_without_a_rate_limit_status():
    with TestClient(app) as client:
        statuses = [_post_resolve(client, INVALID_INTERNAL_API_KEY) for _ in range(UNAUTHENTICATED_REQUESTS)]

    assert set(statuses) == {UNAUTHORIZED_STATUS_CODE}


def test_requests_with_a_wrong_key_do_not_use_up_the_fast_tier_limit():
    small_limiter = SlidingWindowRateLimiter(SMALL_FAST_TIER_LIMIT, REQUEST_WINDOW_SECONDS)
    fast_date_result = {"release_year": 1999, "confidence": "low", "source": "fast-tier-musicbrainz", "lane": "musicbrainz"}
    with (
        patch("app.rate_limit.fast_tier_rate_limiter", small_limiter),
        patch("app.metadata.fast_tier_router.date_fast", return_value=fast_date_result),
        TestClient(app) as client,
    ):
        for _ in range(UNAUTHENTICATED_REQUESTS):
            client.post(
                "/metadata/date-fast", json=FAST_TIER_BODY, headers={INTERNAL_API_KEY_HEADER: INVALID_INTERNAL_API_KEY}
            )
        status_code = client.post(
            "/metadata/date-fast", json=FAST_TIER_BODY, headers={INTERNAL_API_KEY_HEADER: settings.internal_service_api_key}
        ).status_code

    assert status_code == SUCCESS_STATUS_CODE
