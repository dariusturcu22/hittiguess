import logging
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass

from app.config import settings
from app.dedup.embedding_client import generate_embedding
from app.dedup.normalize import normalize_artist_and_title
from app.dedup.repository import find_best_verified_match
from app.dedup.schemas import VerifiedSongMatch
from app.metadata import content_safety
from app.metadata.candidates import (
    DiscogsCandidate,
    MusicBrainzCandidate,
    SourceCandidate,
    WikidataCandidate,
    WikipediaEntry,
)
from app.metadata.content_safety_prompts import build_precheck_prompt
from app.metadata.llm import extract_structured
from app.metadata.schemas import MetadataResolveResponse, SongMetadataResult, SubmissionPreCheckResult, VideoInfoItem
from app.metadata.sources import discogs, musicbrainz, wikidata, wikipedia, youtube
from app.metadata.sources.util import clean_youtube_text, extract_youtube_playlist_id, strip_featured_artist_suffix
from app.metadata.verification import (
    VerificationRoute,
    VerificationStatus,
    _all_three_agree,
    _extract_earliest_year,
    evaluate_lock,
    route_to_verification_status,
)

logger = logging.getLogger(__name__)

# Fetch the three structured sources concurrently; Wikipedia runs only when they disagree.
STRUCTURED_SOURCE_WORKER_COUNT = 3
EMPTY_SOURCE_RESULT: list = []

MUSICBRAINZ_SOURCE = "musicbrainz"
DISCOGS_SOURCE = "discogs"
WIKIDATA_SOURCE = "wikidata"
STRUCTURED_SOURCE_MODULES = {MUSICBRAINZ_SOURCE: musicbrainz, DISCOGS_SOURCE: discogs, WIKIDATA_SOURCE: wikidata}

SUCCESS_STATUS = "SUCCESS"
REJECTED_STATUS = "REJECTED"
ERROR_STATUS = "ERROR"

# Cosine distance below which an existing verified song counts as a duplicate match.
HIGH_CONFIDENCE_COSINE_DISTANCE_THRESHOLD = 0.08

DUPLICATE_MATCH_SOURCE_LABEL = "pgvector-duplicate-match"
VERIFIED_STATUS = "VERIFIED"
DEFAULT_DUPLICATE_MATCH_CONFIDENCE = "high"
LOCKED_SOURCE_LABEL = "musicbrainz+discogs+wikidata-lock"
WIKIPEDIA_ASSISTED_LOCK_SOURCE_LABEL = "wikipedia-assisted-lock"
RECONCILED_SOURCE_LABEL = "four-source-reconciliation"
MANUAL_REVIEW_SOURCE_LABEL = "no-source-data"
UPLOAD_YEAR_SOURCE_LABEL = "youtube-upload-year"
DESCRIPTION_YEAR_SOURCE_LABEL = "youtube-description-year"
VIDEO_YEAR_CONFIDENCE = "low"
MINIMUM_RELEASE_YEAR = 1000


def _clean_title_and_artist(youtube_data: dict[str, str]) -> tuple[str, str]:
    title = clean_youtube_text(youtube_data.get("video_title"))
    artist = clean_youtube_text(youtube_data.get("channel_title"))
    return title, artist


def upload_year_of(youtube_data: dict[str, object]) -> int | None:
    upload_year = str(youtube_data.get("upload_year", ""))
    return int(upload_year) if upload_year.isdigit() else None


def _description_year(youtube_data: dict[str, object], precheck: SubmissionPreCheckResult) -> int | None:
    """Accept the extracted year only when the description contains it and it is not after the upload."""
    stated_year = precheck.original_release_year
    if stated_year is None or str(stated_year) not in str(youtube_data.get("description", "")):
        return None
    upload_year = upload_year_of(youtube_data)
    if stated_year < MINIMUM_RELEASE_YEAR or upload_year is None or stated_year > upload_year:
        return None
    return stated_year


def _run_precheck(youtube_data: dict[str, object]) -> SubmissionPreCheckResult:
    """Extract display metadata and run safety classification in one precheck call."""
    prompt = build_precheck_prompt(
        str(youtube_data.get("video_title", "")),
        str(youtube_data.get("channel_title", "")),
        str(youtube_data.get("description", "")),
        str(youtube_data.get("category_id", "unknown")),
        youtube_data.get("duration_seconds"),
    )
    return extract_structured(prompt, SubmissionPreCheckResult)


@dataclass(frozen=True)
class SourceStageResult:
    """Candidate list, earliest year, and optional Wikidata sitelinks count for one source."""

    candidates: list[SourceCandidate]
    earliest_year: int | None
    sitelinks_count: int | None = None


def _source_query(title: str, main_artists: list[str]) -> tuple[str, list[str]]:
    """Strip featured-artist suffixes from title and copy main artists for source lookup."""
    return strip_featured_artist_suffix(title), list(main_artists)


def _fetch_source(source_search, title: str, artist_query: str | list[str]) -> object:
    try:
        return source_search(title, artist_query)
    except Exception as source_error:
        logger.warning("Metadata source %s failed, continuing without it: %s", source_search.__module__, source_error)
        return EMPTY_SOURCE_RESULT


def _track_sitelinks_count(wikidata_candidates: list[WikidataCandidate]) -> int | None:
    track_entity_id = wikidata_candidates[0].entity_id if wikidata_candidates else None
    return wikidata.get_sitelinks_count(track_entity_id) if track_entity_id else None


def run_structured_source_stage(
    source_name: str, title: str, main_artists: list[str], *, raise_on_failure: bool = False
) -> SourceStageResult:
    """Query one structured source; returns empty candidates on failure unless raise_on_failure is True."""
    source_query_title, main_artist_names = _source_query(title, main_artists)
    source_module = STRUCTURED_SOURCE_MODULES[source_name]
    source_artist_query: list[str] = main_artist_names
    if raise_on_failure:
        candidates = source_module.search_or_raise(source_query_title, source_artist_query)
    else:
        candidates = _fetch_source(source_module.search, source_query_title, source_artist_query)
    sitelinks_count = _track_sitelinks_count(candidates) if source_name == WIKIDATA_SOURCE else None
    return SourceStageResult(
        candidates=candidates, earliest_year=_extract_earliest_year(candidates), sitelinks_count=sitelinks_count
    )


def run_wikipedia_stage(
    title: str, main_artists: list[str], *, raise_on_failure: bool = False
) -> list[WikipediaEntry]:
    """Fetch Wikipedia lead-section entries when structured sources do not lock."""
    source_query_title, main_artist_names = _source_query(title, main_artists)
    display_artists = " & ".join(main_artist_names)
    if raise_on_failure:
        return wikipedia.search_or_raise(source_query_title, display_artists)
    return wikipedia.search(source_query_title, display_artists)


def structured_sources_agree(
    musicbrainz_year: int | None, discogs_year: int | None, wikidata_year: int | None
) -> bool:
    return _all_three_agree(musicbrainz_year, discogs_year, wikidata_year)


def _gather_structured_sources(title: str, main_artists: list[str]) -> dict[str, SourceStageResult]:
    """Query MusicBrainz, Discogs, and Wikidata concurrently in a thread pool."""
    with ThreadPoolExecutor(max_workers=STRUCTURED_SOURCE_WORKER_COUNT) as executor:
        pending = {
            source_name: executor.submit(run_structured_source_stage, source_name, title, main_artists)
            for source_name in STRUCTURED_SOURCE_MODULES
        }
        return {source_name: future.result() for source_name, future in pending.items()}


def _build_duplicate_match_result(match: VerifiedSongMatch) -> SongMetadataResult:
    return SongMetadataResult(
        title=match.title,
        main_artists=match.main_artists,
        featured_artists=match.featured_artists,
        release_year=match.release_year,
        color=match.color or "",
        confidence=match.confidence or DEFAULT_DUPLICATE_MATCH_CONFIDENCE,
        source=DUPLICATE_MATCH_SOURCE_LABEL,
        reasoning=(
            f"Matched existing verified song {match.id} by cosine distance "
            f"{match.cosine_distance:.4f}, at or below the "
            f"{HIGH_CONFIDENCE_COSINE_DISTANCE_THRESHOLD} high-confidence threshold. "
            "Reused its data instead of re-running the metadata pipeline."
        ),
        verification_status=VERIFIED_STATUS,
        canonical_song_id=match.id,
    )


def _check_for_duplicate(title: str, artist: str, youtube_id: str | None = None) -> SongMetadataResult | None:
    """Look up a verified duplicate by normalized title/artist embedding.

    Database or embedding errors fall back to None so the full pipeline still runs.
    """
    try:
        normalized_text = normalize_artist_and_title(artist, title)
        embedding = generate_embedding(normalized_text)
        best_match = find_best_verified_match(embedding, excluded_youtube_id=youtube_id)
    except Exception as duplicate_check_error:
        logger.warning("Duplicate-detection check failed, proceeding with the full pipeline: %s", duplicate_check_error)
        return None

    if best_match is None or best_match.cosine_distance > HIGH_CONFIDENCE_COSINE_DISTANCE_THRESHOLD:
        return None

    return _build_duplicate_match_result(best_match)


def run_reconciliation_stage(
    title: str,
    main_artists: list[str],
    featured_artists: list[str],
    color: str,
    musicbrainz_candidates: list[MusicBrainzCandidate],
    discogs_candidates: list[DiscogsCandidate],
    wikidata_candidates: list[WikidataCandidate],
    wikipedia_entries: list[WikipediaEntry],
    sitelinks_count: int | None,
    *,
    raise_on_failure: bool = False,
    upload_year: int | None = None,
    description_year: int | None = None,
) -> SongMetadataResult:
    """Resolve the release year from source candidates via lock rules or LLM reconciliation.

    When every source returns nothing, proposes description_year, or else upload_year, for review.
    """
    source_query_title, main_artist_names = _source_query(title, main_artists)
    display_artists = " & ".join(main_artist_names)
    release_year, confidence, route = evaluate_lock(
        source_query_title,
        display_artists,
        musicbrainz_candidates,
        discogs_candidates,
        wikidata_candidates,
        wikipedia_entries,
        raise_on_failure=raise_on_failure,
    )
    verification_status = route_to_verification_status(route)
    video_year = upload_year if description_year is None else description_year
    if route == VerificationRoute.MANUAL_REVIEW and video_year is not None:
        video_year_evidence = (
            f"The video was uploaded in {upload_year}"
            if description_year is None
            else f"The video description states {description_year}"
        )
        return SongMetadataResult(
            title=title,
            main_artists=main_artists,
            featured_artists=featured_artists,
            release_year=video_year,
            color=color,
            confidence=VIDEO_YEAR_CONFIDENCE,
            source=UPLOAD_YEAR_SOURCE_LABEL if description_year is None else DESCRIPTION_YEAR_SOURCE_LABEL,
            reasoning=(
                f"No source, including Wikipedia, returned a year. {video_year_evidence}, "
                "proposed for review as the release year."
            ),
            verification_status=VerificationStatus.NEEDS_REVIEW.value,
            sitelinks_count=sitelinks_count,
        )

    source_label = {
        VerificationRoute.LOCKED: LOCKED_SOURCE_LABEL,
        VerificationRoute.LOCKED_WITH_WIKIPEDIA: WIKIPEDIA_ASSISTED_LOCK_SOURCE_LABEL,
        VerificationRoute.LLM_RECONCILED: RECONCILED_SOURCE_LABEL,
        VerificationRoute.MANUAL_REVIEW: MANUAL_REVIEW_SOURCE_LABEL,
    }[route]

    reasoning_by_route = {
        VerificationRoute.LOCKED: (
            f"All three structured sources (MusicBrainz, Discogs, Wikidata) agree on {release_year}. "
            "Locked without Wikipedia extraction or year reconciliation."
        ),
        VerificationRoute.LOCKED_WITH_WIKIPEDIA: (
            f"At least two sources support the earliest year {release_year} after Wikipedia extraction. "
            "Locked with no four-source reconciliation call."
        ),
        VerificationRoute.LLM_RECONCILED: (
            "Structured sources disagreed or one or more returned no data. "
            f"Wikipedia was fetched and four-source reconciliation produced {release_year}."
        ),
        VerificationRoute.MANUAL_REVIEW: (
            "No source, including Wikipedia, returned any data for this song. "
            "Routes to manual review for human entry of the release year."
        ),
    }

    return SongMetadataResult(
        title=title,
        main_artists=main_artists,
        featured_artists=featured_artists,
        release_year=release_year,
        color=color,
        confidence=confidence,
        source=source_label,
        reasoning=reasoning_by_route[route],
        verification_status=verification_status.value,
        sitelinks_count=sitelinks_count,
    )


def _run_verification_pipeline(
    title: str,
    main_artists: list[str],
    color: str,
    featured_artists: list[str],
    *,
    upload_year: int | None = None,
    description_year: int | None = None,
) -> SongMetadataResult:
    """Run structured source lookups, conditional Wikipedia fetch, and reconciliation."""
    structured_results = _gather_structured_sources(title, main_artists)
    musicbrainz_result = structured_results[MUSICBRAINZ_SOURCE]
    discogs_result = structured_results[DISCOGS_SOURCE]
    wikidata_result = structured_results[WIKIDATA_SOURCE]

    wikipedia_entries: list[WikipediaEntry] = []
    if not structured_sources_agree(
        musicbrainz_result.earliest_year, discogs_result.earliest_year, wikidata_result.earliest_year
    ):
        wikipedia_entries = run_wikipedia_stage(title, main_artists)

    return run_reconciliation_stage(
        title,
        main_artists,
        featured_artists,
        color,
        musicbrainz_result.candidates,
        discogs_result.candidates,
        wikidata_result.candidates,
        wikipedia_entries,
        wikidata_result.sitelinks_count,
        upload_year=upload_year,
        description_year=description_year,
    )


def finish_resolution(result: SongMetadataResult, duration_seconds: int | None) -> MetadataResolveResponse:
    """Attach video duration and wrap a verified result as a success response."""
    result = result.model_copy(update={"duration_seconds": duration_seconds})
    return MetadataResolveResponse(status=SUCCESS_STATUS, model=settings.deepinfra_model, content=result)


class InvalidPlaylistLinkError(Exception):
    """Raised when a playlist link or id cannot be parsed."""


def expand_playlist(playlist_url_or_id: str) -> list[str]:
    playlist_id = extract_youtube_playlist_id(playlist_url_or_id)
    if playlist_id is None:
        raise InvalidPlaylistLinkError(
            f"Not a valid YouTube playlist link or id: {playlist_url_or_id}"
        )
    return youtube.fetch_playlist_video_ids(playlist_id)


def fetch_video_info(video_ids: list[str]) -> list[VideoInfoItem]:
    """Fetch raw YouTube titles and channel names for display, omitting unrecognized ids."""
    video_info_by_id = youtube.fetch_video_titles_and_channels(video_ids)
    return [
        VideoInfoItem(video_id=video_id, title=info["title"], channel_title=info["channel_title"])
        for video_id, info in video_info_by_id.items()
    ]


@dataclass(frozen=True)
class IdentifiedSubmission:
    title: str
    main_artists: list[str]
    featured_artists: list[str]
    color: str
    duration_seconds: int | None = None
    upload_year: int | None = None
    description_year: int | None = None


def identify_from_youtube_data(
    youtube_data: dict[str, object], youtube_id: str | None = None
) -> MetadataResolveResponse | IdentifiedSubmission:
    """Run hard filtering, duplicate check, and precheck classification on YouTube data.

    When youtube_id is given, exclude the song that already owns it from duplicate matching.
    """
    category_id = str(youtube_data.get("category_id", "unknown"))
    duration_seconds = youtube_data.get("duration_seconds")

    if content_safety.fails_hard_filter(category_id, duration_seconds):
        return MetadataResolveResponse(
            status=REJECTED_STATUS,
            model=settings.deepinfra_model,
            content=None,
            rejection_reason=content_safety.RejectionReason.NOT_MUSIC,
            rejection_detail=content_safety.NOT_MUSIC_REJECTION_DETAIL,
        )

    regex_title, regex_artist = _clean_title_and_artist(youtube_data)

    duplicate_match_result = _check_for_duplicate(regex_title, regex_artist, youtube_id)
    if duplicate_match_result is not None:
        duplicate_match_result = duplicate_match_result.model_copy(update={"duration_seconds": duration_seconds})
        return MetadataResolveResponse(status=SUCCESS_STATUS, model=settings.deepinfra_model, content=duplicate_match_result)

    precheck = _run_precheck(youtube_data)

    content_safety_outcome = content_safety.evaluate_precheck(
        precheck, str(youtube_data.get("video_title", "")), str(youtube_data.get("channel_title", ""))
    )
    if content_safety_outcome.rejected:
        return MetadataResolveResponse(
            status=REJECTED_STATUS,
            model=settings.deepinfra_model,
            content=None,
            rejection_reason=content_safety_outcome.rejection_reason,
            rejection_detail=content_safety_outcome.rejection_detail,
        )

    return IdentifiedSubmission(
        title=precheck.title or regex_title,
        main_artists=precheck.main_artists or ([regex_artist] if regex_artist else []),
        featured_artists=precheck.featured_artists or [],
        color=precheck.color,
        duration_seconds=duration_seconds,
        upload_year=upload_year_of(youtube_data),
        description_year=_description_year(youtube_data, precheck),
    )


def identify_submission(youtube_url: str) -> MetadataResolveResponse | IdentifiedSubmission:
    """Fetch YouTube metadata and run identify_from_youtube_data."""
    return identify_from_youtube_data(youtube.fetch_youtube_metadata(youtube_url))


def resolve_metadata(youtube_url: str) -> MetadataResolveResponse:
    try:
        identified = identify_submission(youtube_url)
        if isinstance(identified, MetadataResolveResponse):
            return identified

        result = _run_verification_pipeline(
            identified.title,
            identified.main_artists,
            identified.color,
            identified.featured_artists,
            upload_year=identified.upload_year,
            description_year=identified.description_year,
        )
        return finish_resolution(result, identified.duration_seconds)
    except Exception as pipeline_error:
        logger.warning("Metadata pipeline failed: %s", pipeline_error)
        return MetadataResolveResponse(status=ERROR_STATUS, model=settings.deepinfra_model, content=None)
