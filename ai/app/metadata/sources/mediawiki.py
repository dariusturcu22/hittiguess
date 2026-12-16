"""Paced requests to one MediaWiki wiki, signed in when a bot password is configured."""

import time
from collections.abc import Callable
from functools import cached_property

import httpx

from app.metadata.sources.http_retry import get_with_backoff
from app.metadata.sources.mediawiki_auth import build_authenticated_client
from app.metadata.sources.pacing import PersistedRequestPacer
from app.metadata.sources.util import METADATA_SOURCE_USER_AGENT

REQUEST_TIMEOUT_SECONDS = 10.0
# Wikimedia allows 10 requests/min anonymous and 200/min for authenticated accounts.
ANONYMOUS_LIMIT_PER_MINUTE = 10
AUTHENTICATED_LIMIT_PER_MINUTE = 200
RATE_LIMIT_TARGET_UTILIZATION = 0.67
SECONDS_PER_MINUTE = 60


class MediaWikiClient:
    """Bot passwords are issued per wiki, so each wiki has its own credentials and pace."""

    def __init__(
        self,
        api_url: str,
        stage: str,
        bot_credentials: Callable[[], tuple[str | None, str | None]],
    ) -> None:
        self.api_url = api_url
        self._bot_credentials = bot_credentials
        self._pacer = PersistedRequestPacer(stage)

    @cached_property
    def _authenticated_client(self) -> httpx.Client | None:
        bot_username, bot_password = self._bot_credentials()
        return build_authenticated_client(self.api_url, bot_username, bot_password)

    def delay_seconds(self) -> float:
        limit_per_minute = (
            AUTHENTICATED_LIMIT_PER_MINUTE if self._authenticated_client is not None else ANONYMOUS_LIMIT_PER_MINUTE
        )
        return SECONDS_PER_MINUTE / (limit_per_minute * RATE_LIMIT_TARGET_UTILIZATION)

    def get(self, params: dict) -> dict:
        self._pacer.wait(self.delay_seconds())
        request_started_at = time.monotonic()
        response = get_with_backoff(
            self.api_url,
            params=params,
            headers={"User-Agent": METADATA_SOURCE_USER_AGENT},
            timeout=REQUEST_TIMEOUT_SECONDS,
            client=self._authenticated_client,
        )
        self._pacer.record_response_time(time.monotonic() - request_started_at)
        return response.json()
