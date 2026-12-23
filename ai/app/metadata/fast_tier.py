"""Provisional single-source release-year lookup across MusicBrainz and Wikipedia lanes."""

import logging
import threading
from contextlib import contextmanager

from app.config import settings
from app.metadata.schemas import FastDateResponse, IdentifiedSong, IdentifyResponse
from app.metadata.service import (
    ERROR_STATUS,
    SUCCESS_STATUS,
    MetadataResolveResponse,
    identify_submission,
)
from app.metadata.sources import musicbrainz, wikipedia
from app.metadata.sources.util import strip_featured_artist_suffix
from app.metadata.stages.errors import StageFailure
from app.metadata.verification import _extract_earliest_year, _run_wikipedia_extraction
from app.observability.error_reporting import report_source_failure

logger = logging.getLogger(__name__)

MUSICBRAINZ_LANE = "musicbrainz"
WIKIPEDIA_LANE = "wikipedia"
# Estimated seconds per song per lane used to order work-stealing dispatch.
EXPECTED_SECONDS_PER_SONG = {MUSICBRAINZ_LANE: 3.0, WIKIPEDIA_LANE: 4.5}
PROVISIONAL_CONFIDENCE = "low"
SOURCE_LABEL_PREFIX = "fast-tier-"
NO_ANSWER_SOURCE_LABEL = "fast-tier-no-answer"


class FastTierLookupError(Exception):
    """A lane failed and no other lane found a year, so the empty result is not an answer."""


class LaneDispatcher:
    """Select the lane expected to finish its queued work soonest."""

    def __init__(self, expected_seconds_per_song: dict[str, float]) -> None:
        self._expected_seconds_per_song = expected_seconds_per_song
        self._in_flight = {lane: 0 for lane in expected_seconds_per_song}
        self._lock = threading.Lock()

    def lane_order(self) -> list[str]:
        with self._lock:
            return sorted(
                self._in_flight,
                key=lambda lane: (self._in_flight[lane] + 1) * self._expected_seconds_per_song[lane],
            )

    @contextmanager
    def occupy(self, lane: str):
        with self._lock:
            self._in_flight[lane] += 1
        try:
            yield
        finally:
            with self._lock:
                self._in_flight[lane] -= 1


lane_dispatcher = LaneDispatcher(EXPECTED_SECONDS_PER_SONG)


def _musicbrainz_year(title: str, main_artists: list[str]) -> int | None:
    return _extract_earliest_year(musicbrainz.search_or_raise(title, main_artists))


def _wikipedia_year(title: str, main_artists: list[str]) -> int | None:
    display_artists = " & ".join(main_artists)
    entries = wikipedia.search_or_raise(title, display_artists)
    if not entries:
        return None
    extraction = _run_wikipedia_extraction(title, display_artists, entries, raise_on_failure=True)
    return extraction.release_year if extraction else None


LANE_LOOKUPS = {MUSICBRAINZ_LANE: _musicbrainz_year, WIKIPEDIA_LANE: _wikipedia_year}


def identify(youtube_url: str) -> IdentifyResponse:
    try:
        outcome = identify_submission(youtube_url)
    except Exception as identify_error:
        logger.warning("Fast-tier identify failed: %s", identify_error)
        return IdentifyResponse(status=ERROR_STATUS, model=settings.deepinfra_model)

    if isinstance(outcome, MetadataResolveResponse):
        return IdentifyResponse(
            status=outcome.status,
            model=outcome.model,
            duplicate=outcome.content,
            rejection_reason=outcome.rejection_reason,
            rejection_detail=outcome.rejection_detail,
        )
    return IdentifyResponse(
        status=SUCCESS_STATUS,
        model=settings.deepinfra_model,
        identified=IdentifiedSong(
            title=outcome.title,
            main_artists=outcome.main_artists,
            featured_artists=outcome.featured_artists,
            color=outcome.color,
            duration_seconds=outcome.duration_seconds,
        ),
    )


def date_fast(title: str, main_artists: list[str]) -> FastDateResponse:
    query_title = strip_featured_artist_suffix(title)
    any_lane_failed = False
    for lane in lane_dispatcher.lane_order():
        with lane_dispatcher.occupy(lane):
            try:
                release_year = LANE_LOOKUPS[lane](query_title, main_artists)
            except Exception as lane_error:
                cause = lane_error.error if isinstance(lane_error, StageFailure) else lane_error
                report_source_failure(lane, cause, title, " & ".join(main_artists))
                any_lane_failed = True
                release_year = None
        if release_year is not None:
            return FastDateResponse(
                release_year=release_year,
                confidence=PROVISIONAL_CONFIDENCE,
                source=f"{SOURCE_LABEL_PREFIX}{lane}",
                lane=lane,
            )
    if any_lane_failed:
        raise FastTierLookupError("Fast-tier year lookup failed")
    return FastDateResponse(release_year=None, confidence=PROVISIONAL_CONFIDENCE, source=NO_ANSWER_SOURCE_LABEL, lane=None)
