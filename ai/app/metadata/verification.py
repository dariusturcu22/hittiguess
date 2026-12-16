"""Lock evaluation and fallback LLM reconciliation for song release years."""

import logging
from collections import Counter
from collections.abc import Sequence
from enum import StrEnum

from app.config import settings
from app.metadata.candidates import (
    ALBUM_QUERY,
    TRACK_QUERY,
    DiscogsCandidate,
    MusicBrainzCandidate,
    SourceCandidate,
    WikidataCandidate,
    WikipediaEntry,
)
from app.metadata.llm import extract_structured, synthesize_with_model
from app.metadata.prompts import build_four_sources_prompt, build_wikipedia_extraction_prompt
from app.metadata.schemas import LlmExtractionResult
from app.metadata.stages.errors import StageFailure
from app.metadata.stages.schemas import StageProvider

logger = logging.getLogger(__name__)


class VerificationRoute(StrEnum):
    LOCKED = "locked"
    LOCKED_WITH_WIKIPEDIA = "locked_with_wikipedia"
    LLM_RECONCILED = "llm_reconciled"
    MANUAL_REVIEW = "manual_review"


class VerificationStatus(StrEnum):
    VERIFIED = "VERIFIED"
    NEEDS_REVIEW = "NEEDS_REVIEW"
    MANUAL_ENTRY = "MANUAL_ENTRY"


def _extract_earliest_year(candidates: Sequence[SourceCandidate]) -> int | None:
    """Return the earliest valid year across a source's candidates."""
    resolved_years = [candidate.release_year for candidate in candidates if candidate.release_year is not None]
    return min(resolved_years) if resolved_years else None


def _all_three_agree(
    musicbrainz_year: int | None,
    discogs_year: int | None,
    wikidata_year: int | None,
) -> bool:
    """Return True only when all three structured sources returned the same non-null year."""
    return (
        musicbrainz_year is not None
        and discogs_year is not None
        and wikidata_year is not None
        and musicbrainz_year == discogs_year == wikidata_year
    )


MINIMUM_SUPPORTING_SOURCES = 2


def _earliest_year_for_query(candidates: Sequence[SourceCandidate], query: str) -> int | None:
    return _extract_earliest_year([candidate for candidate in candidates if candidate.query == query])


def _earliest_supported_year(
    musicbrainz_year: int | None,
    discogs_year: int | None,
    wikidata_candidates: list[WikidataCandidate],
    wikipedia_year: int | None,
) -> int | None:
    """Return the earliest year reported by at least two sources.

    Wikidata's album year votes only when MusicBrainz reports the same year, avoiding original-edition bias.
    """
    wikidata_track_year = _earliest_year_for_query(wikidata_candidates, TRACK_QUERY)
    wikidata_album_year = _earliest_year_for_query(wikidata_candidates, ALBUM_QUERY)
    album_vote = wikidata_album_year if wikidata_album_year == musicbrainz_year else None
    votes = Counter(year for year in (musicbrainz_year, discogs_year, wikidata_track_year, album_vote, wikipedia_year) if year)
    supported_years = [year for year, count in votes.items() if count >= MINIMUM_SUPPORTING_SOURCES]
    return min(supported_years) if supported_years else None


def evaluate_lock(
    title: str,
    artist: str,
    musicbrainz_candidates: list[MusicBrainzCandidate],
    discogs_candidates: list[DiscogsCandidate],
    wikidata_candidates: list[WikidataCandidate],
    wikipedia_entries: list[WikipediaEntry],
    *,
    raise_on_failure: bool = False,
) -> tuple[int | None, str, VerificationRoute]:
    """Evaluate three-way locks, Wikipedia-assisted locks, or LLM reconciliation for one song."""
    musicbrainz_year = _extract_earliest_year(musicbrainz_candidates)
    discogs_year = _extract_earliest_year(discogs_candidates)
    wikidata_year = _extract_earliest_year(wikidata_candidates)

    if _all_three_agree(musicbrainz_year, discogs_year, wikidata_year):
        return musicbrainz_year, "high", VerificationRoute.LOCKED

    extraction_result = _run_wikipedia_extraction(title, artist, wikipedia_entries, raise_on_failure=raise_on_failure)
    wikipedia_year = extraction_result.release_year if extraction_result else None
    wikipedia_confidence = extraction_result.confidence if extraction_result else None

    wikipedia_assisted_lock_year = _earliest_supported_year(
        musicbrainz_year, discogs_year, wikidata_candidates, wikipedia_year
    )
    if wikipedia_assisted_lock_year is not None:
        return wikipedia_assisted_lock_year, "high", VerificationRoute.LOCKED_WITH_WIKIPEDIA

    all_sources_empty = (
        musicbrainz_year is None
        and discogs_year is None
        and wikidata_year is None
        and wikipedia_year is None
    )
    if all_sources_empty:
        return None, "low", VerificationRoute.MANUAL_REVIEW

    reconciliation_result = _run_four_source_reconciliation(
        title,
        artist,
        musicbrainz_candidates,
        discogs_candidates,
        wikidata_candidates,
        wikipedia_year,
        wikipedia_confidence,
        raise_on_failure=raise_on_failure,
    )
    if reconciliation_result is None or reconciliation_result.release_year is None:
        return None, "low", VerificationRoute.MANUAL_REVIEW

    return reconciliation_result.release_year, reconciliation_result.confidence, VerificationRoute.LLM_RECONCILED


def route_to_verification_status(route: VerificationRoute) -> VerificationStatus:
    """Map a verification route to the VerificationStatus persisted by the core service."""
    if route in {VerificationRoute.LOCKED, VerificationRoute.LOCKED_WITH_WIKIPEDIA}:
        return VerificationStatus.VERIFIED
    if route == VerificationRoute.LLM_RECONCILED:
        return VerificationStatus.NEEDS_REVIEW
    return VerificationStatus.MANUAL_ENTRY


def _run_wikipedia_extraction(
    title: str,
    artist: str,
    wikipedia_entries: list[WikipediaEntry],
    *,
    raise_on_failure: bool = False,
) -> LlmExtractionResult | None:
    """Extract a release year from Wikipedia prose; propagates StageFailure when raise_on_failure is True."""
    try:
        extraction_prompt = build_wikipedia_extraction_prompt(title, artist, wikipedia_entries)
        return extract_structured(extraction_prompt, LlmExtractionResult)
    except Exception as extraction_error:
        if raise_on_failure:
            raise StageFailure(StageProvider.DEEPINFRA, extraction_error) from extraction_error
        logger.warning("Wikipedia extraction failed for %r by %r: %s", title, artist, extraction_error)
        return None


def _run_four_source_reconciliation(
    title: str,
    artist: str,
    musicbrainz_candidates: list[MusicBrainzCandidate],
    discogs_candidates: list[DiscogsCandidate],
    wikidata_candidates: list[WikidataCandidate],
    wikipedia_year: int | None,
    wikipedia_confidence: str | None,
    *,
    raise_on_failure: bool = False,
) -> LlmExtractionResult | None:
    """Reconcile conflicting source candidates via LLM; propagates StageFailure when raise_on_failure is True."""
    try:
        reconciliation_prompt = build_four_sources_prompt(
            title,
            artist,
            musicbrainz_candidates,
            discogs_candidates,
            wikidata_candidates,
            wikipedia_year,
            wikipedia_confidence,
        )
        return synthesize_with_model(reconciliation_prompt, settings.reconciliation_model, LlmExtractionResult)
    except Exception as reconciliation_error:
        if raise_on_failure:
            raise StageFailure(StageProvider.OPENAI, reconciliation_error) from reconciliation_error
        logger.warning(
            "Four-source reconciliation failed for %r by %r: %s", title, artist, reconciliation_error
        )
        return None
