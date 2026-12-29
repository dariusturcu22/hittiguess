import re
from enum import Enum
from typing import Literal

from pydantic import BaseModel, Field, field_validator
from app.metadata.sources.util import YOUTUBE_VIDEOS_BATCH_SIZE

ConfidenceLevel = Literal["low", "medium", "high"]
LOW_CONFIDENCE = "low"
VALID_CONFIDENCE_LEVELS = frozenset({"low", "medium", "high"})
HEX_COLOR_PATTERN = re.compile(r"[0-9a-fA-F]{6}")
DEFAULT_SONG_COLOR = "cba6f7"


def _normalize_confidence(value: object) -> ConfidenceLevel:
    normalized_value = str(value).strip().lower()
    if normalized_value in VALID_CONFIDENCE_LEVELS:
        return normalized_value
    return LOW_CONFIDENCE


class ConfidenceNormalizedModel(BaseModel):
    @field_validator("confidence", mode="before", check_fields=False)
    @classmethod
    def normalize_confidence(cls, value: object) -> ConfidenceLevel:
        return _normalize_confidence(value)


class LlmExtractionResult(ConfidenceNormalizedModel):
    """Structured-output shape for Wikipedia extraction and four-source reconciliation."""

    title: str
    artist: str
    release_year: int | None
    confidence: ConfidenceLevel
    reasoning: str


class SubmissionPreCheckResult(BaseModel):
    """Structured-output shape for title/artist and stated year extraction, color, injection, and song classification."""

    title: str | None
    main_artists: list[str] = []
    featured_artists: list[str] = []
    original_release_year: int | None = None
    color: str
    contains_injection_attempt: bool
    injection_reasoning: str
    is_song: bool
    is_compilation: bool
    classification_confidence: ConfidenceLevel
    classification_reasoning: str

    @field_validator("color")
    @classmethod
    def require_hex_color(cls, value: str) -> str:
        hex_digits = value.strip().removeprefix("#")
        return hex_digits if HEX_COLOR_PATTERN.fullmatch(hex_digits) else DEFAULT_SONG_COLOR

    @field_validator("classification_confidence", mode="before")
    @classmethod
    def normalize_classification_confidence(cls, value: object) -> ConfidenceLevel:
        return _normalize_confidence(value)


class MetadataResolveRequest(BaseModel):
    youtube_url: str


class RejectionReason(str, Enum):
    NOT_MUSIC = "NOT_MUSIC"
    COMPILATION = "COMPILATION"
    PROMPT_INJECTION = "PROMPT_INJECTION"


class SongClassification(BaseModel):
    is_song: bool
    is_compilation: bool
    confidence: str
    reasoning: str


class InjectionCheckResult(BaseModel):
    contains_injection_attempt: bool
    reasoning: str


class SongMetadataResult(ConfidenceNormalizedModel):
    title: str
    main_artists: list[str] = []
    featured_artists: list[str] = []
    release_year: int | None
    color: str
    confidence: ConfidenceLevel
    source: str
    reasoning: str
    verification_status: str | None = None
    sitelinks_count: int | None = None
    duration_seconds: int | None = None
    canonical_song_id: int | None = None


class MetadataResolveResponse(BaseModel):
    status: str
    model: str
    content: SongMetadataResult | None = None
    rejection_reason: RejectionReason | None = None
    rejection_detail: str | None = None


class PlaylistVideoIdsRequest(BaseModel):
    playlist_url_or_id: str


class PlaylistVideoIdsResponse(BaseModel):
    video_ids: list[str]


class VideoInfoRequest(BaseModel):
    video_ids: list[str]


class VideoInfoItem(BaseModel):
    video_id: str
    title: str
    channel_title: str


class VideoInfoResponse(BaseModel):
    videos: list[VideoInfoItem]


class IdentifyRequest(BaseModel):
    youtube_url: str


class IdentifiedSong(BaseModel):
    title: str
    main_artists: list[str] = []
    featured_artists: list[str] = []
    color: str
    duration_seconds: int | None = None


class IdentifyResponse(BaseModel):
    """Fast-tier identify response carrying either an identified song or a verified duplicate."""

    status: str
    model: str
    identified: IdentifiedSong | None = None
    duplicate: SongMetadataResult | None = None
    rejection_reason: RejectionReason | None = None
    rejection_detail: str | None = None


class FastDateRequest(BaseModel):
    title: str
    main_artists: list[str]


class FastDateResponse(BaseModel):
    release_year: int | None
    confidence: ConfidenceLevel
    source: str
    lane: str | None


MINIMUM_VIDEO_BATCH_SIZE = 1


class VideoDurationsRequest(BaseModel):
    video_ids: list[str] = Field(min_length=MINIMUM_VIDEO_BATCH_SIZE, max_length=YOUTUBE_VIDEOS_BATCH_SIZE)


class VideoDurationsResponse(BaseModel):
    durations: dict[str, int | None]
