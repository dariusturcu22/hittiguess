import re
import traceback
from types import TracebackType
from typing import Any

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
    r"(?P<prefix>(?:^|[?&])(?:" + "|".join(SECRET_QUERY_PARAMETER_NAMES) + r")=)[^&\s\"')]+",
    re.IGNORECASE,
)


def redact_secrets(text: str) -> str:
    """Mask credential-bearing query parameters in text destined for logs and error reports."""
    return SECRET_QUERY_PARAMETER_PATTERN.sub(rf"\g<prefix>{REDACTED_VALUE}", text)


def format_redacted_exception(
    exception_type: type[BaseException] | None,
    exception_value: BaseException | None,
    exception_traceback: TracebackType | None,
) -> str:
    """Render an exception with its chain and stack trace, with credentials masked."""
    return redact_secrets("".join(traceback.format_exception(exception_type, exception_value, exception_traceback)))


def redact_structure(value: Any) -> Any:
    """Mask credentials in every string of a nested dict, list, or tuple structure."""
    if isinstance(value, str):
        return redact_secrets(value)
    if isinstance(value, dict):
        return {key: redact_structure(item) for key, item in value.items()}
    if isinstance(value, list):
        return [redact_structure(item) for item in value]
    if isinstance(value, tuple):
        return tuple(redact_structure(item) for item in value)
    return value
