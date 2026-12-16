import logging

import httpx

from app.metadata.sources.util import METADATA_SOURCE_USER_AGENT

LOGIN_REQUEST_TIMEOUT_SECONDS = 10.0
LOGIN_SUCCESS_RESULT = "Success"

logger = logging.getLogger(__name__)


def build_authenticated_client(api_url: str, bot_username: str | None, bot_password: str | None) -> httpx.Client | None:
    """Authenticate an httpx.Client via MediaWiki Special:BotPasswords, or return None on failure."""
    if not bot_username or not bot_password:
        return None

    client = httpx.Client(headers={"User-Agent": METADATA_SOURCE_USER_AGENT})
    is_signed_in = False
    try:
        is_signed_in = _log_in(client, api_url, bot_username, bot_password)
        if not is_signed_in:
            logger.warning("MediaWiki sign-in was refused by %s", api_url)
    except Exception:
        logger.warning("MediaWiki sign-in failed for %s", api_url, exc_info=True)
    finally:
        if not is_signed_in:
            client.close()
    return client if is_signed_in else None


def _log_in(client: httpx.Client, api_url: str, bot_username: str, bot_password: str) -> bool:
    token_response = client.get(
        api_url,
        params={"action": "query", "meta": "tokens", "type": "login", "format": "json"},
        timeout=LOGIN_REQUEST_TIMEOUT_SECONDS,
    )
    login_token = token_response.json()["query"]["tokens"]["logintoken"]
    login_response = client.post(
        api_url,
        data={
            "action": "login",
            "lgname": bot_username,
            "lgpassword": bot_password,
            "lgtoken": login_token,
            "format": "json",
        },
        timeout=LOGIN_REQUEST_TIMEOUT_SECONDS,
    )
    return login_response.json().get("login", {}).get("result") == LOGIN_SUCCESS_RESULT
