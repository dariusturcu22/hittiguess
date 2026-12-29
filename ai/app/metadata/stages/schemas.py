"""Request and response schemas for the per-stage metadata pipeline endpoints."""

from enum import StrEnum
from typing import Generic, TypeVar

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel

from app.metadata.candidates import (
    DiscogsCandidate,
    MusicBrainzCandidate,
    SourceCandidate,
    WikidataCandidate,
    WikipediaEntry,
)
from app.metadata.schemas import MetadataResolveResponse, RejectionReason


CandidateType = TypeVar("CandidateType", bound=SourceCandidate)


class StageModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class YoutubeMetadataStageRequest(StageModel):
    youtube_id: str


class VideoFacts(StageModel):
    video_title: str
    channel_title: str
    duration_seconds: int | None = None
    category_id: str
    upload_year: int | None = None
    description_year: int | None = None


class YoutubeStageOutcome(StrEnum):
    IDENTIFIED = "IDENTIFIED"
    REJECTED = "REJECTED"
    DUPLICATE = "DUPLICATE"


class YoutubeMetadataStageResponse(StageModel):
    """YouTube stage outcome carrying identified metadata or the final result on REJECTED/DUPLICATE."""

    outcome: YoutubeStageOutcome
    video: VideoFacts
    title: str | None = None
    artists: list[str] = []
    featured_artists: list[str] = []
    color: str | None = None
    rejection_reason: RejectionReason | None = None
    rejection_detail: str | None = None
    result: MetadataResolveResponse | None = None


class SourceStageRequest(StageModel):
    """title and artists are the YouTube stage's title and main artists, unchanged."""

    title: str
    artists: list[str]
    youtube_id: str | None = None


class StructuredSourceStageResponse(StageModel, Generic[CandidateType]):
    candidates: list[CandidateType]
    earliest_year: int | None


class WikidataStageResponse(StructuredSourceStageResponse[WikidataCandidate]):
    sitelinks_count: int | None = None


class WikipediaStageResponse(StageModel):
    candidates: list[WikipediaEntry]
    earliest_year: int | None = None


class ReconcileStageRequest(StageModel):
    title: str
    artists: list[str]
    featured_artists: list[str] = []
    color: str
    video: VideoFacts
    musicbrainz_candidates: list[MusicBrainzCandidate] = []
    discogs_candidates: list[DiscogsCandidate] = []
    wikidata_candidates: list[WikidataCandidate] = []
    wikipedia_candidates: list[WikipediaEntry] = []
    sitelinks_count: int | None = None
    youtube_id: str | None = None


class StageFailureCause(StrEnum):
    HTTP_ERROR = "HTTP_ERROR"
    TIMEOUT = "TIMEOUT"
    CONNECTION_ERROR = "CONNECTION_ERROR"
    NO_USABLE_METADATA = "NO_USABLE_METADATA"
    OTHER = "OTHER"


class StageProvider(StrEnum):
    YOUTUBE = "YOUTUBE"
    MUSICBRAINZ = "MUSICBRAINZ"
    DISCOGS = "DISCOGS"
    WIKIDATA = "WIKIDATA"
    WIKIPEDIA = "WIKIPEDIA"
    DEEPINFRA = "DEEPINFRA"
    OPENAI = "OPENAI"


class ProviderHint(StrEnum):
    """The provider kinds core's FailureClassifier distinguishes."""

    YOUTUBE_VIDEO_LOOKUP = "YOUTUBE_VIDEO_LOOKUP"
    API_KEY_PROVIDER = "API_KEY_PROVIDER"
    KEYLESS_PROVIDER = "KEYLESS_PROVIDER"


class StageErrorBody(StageModel):
    """Structured stage failure payload; upstreamStatus and provider are None for non-upstream errors."""

    stage: str
    provider: StageProvider | None
    provider_hint: ProviderHint
    cause: StageFailureCause
    upstream_status: int | None
    message: str


class StagePaceLimitBody(StageModel):
    stage: str
    retry_after_seconds: int
    message: str
