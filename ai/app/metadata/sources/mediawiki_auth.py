import httpx

from app.metadata.sources.util import METADATA_SOURCE_USER_AGENT

LOGIN_REQUEST_TIMEOUT_SECONDS = 10.0


def build_authenticated_client(api_url: str, bot_username: str | None, bot_password: str | None) -> httpx.Client | None:
    """Authenticate an httpx.Client via MediaWiki Special:BotPasswords, or return None on failure."""
    if not bot_username or not bot_password:
        return None

    try:
        client = httpx.Client(headers={"User-Agent": METADATA_SOURCE_USER_AGENT})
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
        login_result = login_response.json().get("login", {}).get("result")
        return client if login_result == "Success" else None
    except Exception:
        return None
