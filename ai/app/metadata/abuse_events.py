import logging

logger = logging.getLogger(__name__)

FLAGGED_INJECTION_EVENT = "flagged_injection_attempt"


def record_flagged_injection_attempt(video_title: str, channel_title: str, detail: str) -> None:
    """Log a submission flagged as a prompt-injection attempt."""
    logger.warning(
        "abuse_event=%s video_title=%r channel_title=%r detail=%r",
        FLAGGED_INJECTION_EVENT,
        video_title,
        channel_title,
        detail,
    )
