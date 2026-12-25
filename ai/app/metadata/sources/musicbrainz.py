import json
import logging
import re
import threading
import time
from collections import OrderedDict
from urllib.parse import quote

import httpx

from app.metadata.candidates import ALBUM_QUERY, TRACK_QUERY, MusicBrainzCandidate
from app.metadata.sources.http_retry import (
    RETRYABLE_HTTP_STATUS_CODES,
    get_with_backoff,
    parse_retry_after_seconds,
)
from app.metadata.sources.pace_state import STAGE_MUSICBRAINZ, PaceWaitTooLong
from app.metadata.sources.pacing import PersistedRequestPacer
from app.metadata.sources.util import METADATA_SOURCE_USER_AGENT, escape_lucene, normalize_name
from app.observability.error_reporting import report_source_failure

logger = logging.getLogger(__name__)

SOURCE_NAME = "musicbrainz"

REQUEST_TIMEOUT_SECONDS = 10.0
RELEASE_GROUP_SEARCH_LIMIT = 10
RECORDING_SEARCH_LIMIT = 50
RECORDING_MIN_SCORE = 90
CANDIDATES_TO_KEEP_PER_QUERY = 5

ALBUM_PRIMARY_TYPES = frozenset({"Album", "EP"})
RELEASED_PRIMARY_TYPES = frozenset({"Album", "EP", "Single"})
OFFICIAL_STATUS = "Official"
EXCLUDED_RELEASE_SECONDARY_TYPES = frozenset(
    {"Compilation", "Live", "Remix", "DJ-mix", "Mixtape/Street", "Demo"}
)
EXCLUDED_RECORDING_DISAMBIGUATION_TERMS = (
    "live",
    "remix",
    "acoustic",
    "instrumental",
    "karaoke",
    "demo",
    "edit",
)
TITLE_VERSION_MARKERS = frozenset(
    {
        "album",
        "acoustic",
        "demo",
        "edit",
        "extended",
        "feat",
        "from",
        "ft",
        "instrumental",
        "live",
        "mix",
        "ost",
        "radio",
        "remix",
        "remixes",
        "single",
        "soundtrack",
        "version",
    }
)

MUSICBRAINZ_LIMIT_PER_MINUTE = 60  # Documented limit is 1 request/second per IP.
RATE_LIMIT_TARGET_UTILIZATION = 1.0
BASELINE_DELAY_SECONDS = 60 / (MUSICBRAINZ_LIMIT_PER_MINUTE * RATE_LIMIT_TARGET_UTILIZATION)
SUCCESS_STREAK_BEFORE_EASING = 5  # Require multiple clean calls before reducing backoff.
EASE_STEP_SECONDS = 0.1
BACKOFF_MULTIPLIER = 1.5
MAX_DELAY_SECONDS = 10.0
MAXIMUM_ATTEMPTS_WHEN_THROTTLED = 4
FIRST_THROTTLE_PAUSE_SECONDS = 5.0
# MusicBrainz names who a refusal is for. These values mean server load, not this caller.
RATE_LIMIT_ZONE_HEADER = "x-ratelimit-zone"
RATE_LIMIT_SUBJECT_HEADER = "x-ratelimit-who"
SERVER_LOAD_SUBJECTS = frozenset({"global", "search-shed"})
MAXIMUM_ATTEMPTS_WHEN_SERVER_BUSY = 8
BUSY_SERVER_RETRY_SECONDS = 60.0
# Long enough to cover the longest job retry delay.
RESPONSE_CACHE_LIFETIME_SECONDS = 3600.0
RESPONSE_CACHE_MAXIMUM_ENTRIES = 256


class _AdaptiveRateLimiter:
    """Back off multiplicatively on retryable failures and recover additively toward baseline."""

    def __init__(self, baseline_delay_seconds: float = BASELINE_DELAY_SECONDS):
        self.baseline_delay_seconds = baseline_delay_seconds
        self.delay_seconds = baseline_delay_seconds
        self.consecutive_successes = 0
        self._pacer = PersistedRequestPacer(STAGE_MUSICBRAINZ)

    def wait(self) -> None:
        self._pacer.wait(self.delay_seconds)

    def record_success(self) -> None:
        self.consecutive_successes += 1
        if self.consecutive_successes >= SUCCESS_STREAK_BEFORE_EASING and self.delay_seconds > self.baseline_delay_seconds:
            self.delay_seconds = max(self.baseline_delay_seconds, self.delay_seconds - EASE_STEP_SECONDS)
            self.consecutive_successes = 0

    def record_response_time(self, elapsed_seconds: float) -> None:
        self._pacer.record_response_time(elapsed_seconds)

    def record_failure(self) -> None:
        self.consecutive_successes = 0
        self.delay_seconds = min(self.delay_seconds * BACKOFF_MULTIPLIER, MAX_DELAY_SECONDS)
        self._pacer.hold(self.delay_seconds)


_rate_limiter = _AdaptiveRateLimiter()


class MusicBrainzBusy(PaceWaitTooLong):
    """The server stayed busy. A pipeline stage defers the song without counting a failed attempt."""

    def __init__(self) -> None:
        super().__init__(BUSY_SERVER_RETRY_SECONDS, STAGE_MUSICBRAINZ)


class _ResponseCache:
    """Keep recent successful bodies, so that a retried song repeats only the requests that failed."""

    def __init__(self) -> None:
        self._entries: OrderedDict[str, tuple[float, bytes]] = OrderedDict()
        self._lock = threading.Lock()

    def get(self, url: str) -> bytes | None:
        with self._lock:
            entry = self._entries.get(url)
            if entry is None:
                return None
            stored_at, body = entry
            if time.monotonic() - stored_at > RESPONSE_CACHE_LIFETIME_SECONDS:
                del self._entries[url]
                return None
            self._entries.move_to_end(url)
            return body

    def put(self, url: str, body: bytes) -> None:
        with self._lock:
            self._entries[url] = (time.monotonic(), body)
            self._entries.move_to_end(url)
            while len(self._entries) > RESPONSE_CACHE_MAXIMUM_ENTRIES:
                self._entries.popitem(last=False)

    def clear(self) -> None:
        with self._lock:
            self._entries.clear()


_response_cache = _ResponseCache()


def _is_server_busy(failure: httpx.HTTPError) -> bool:
    return (
        isinstance(failure, httpx.HTTPStatusError)
        and failure.response.headers.get(RATE_LIMIT_SUBJECT_HEADER) in SERVER_LOAD_SUBJECTS
    )


def _log_refusal(failure: httpx.HTTPError) -> None:
    """Record which limit refused a request, since only server load keeps the pace."""
    if isinstance(failure, httpx.HTTPStatusError):
        logger.warning(
            "MusicBrainz refused a request: status %s, zone %s, who %s",
            failure.response.status_code,
            failure.response.headers.get(RATE_LIMIT_ZONE_HEADER),
            failure.response.headers.get(RATE_LIMIT_SUBJECT_HEADER),
        )
    else:
        logger.warning("MusicBrainz request failed: %s", type(failure).__name__)


def _is_retryable(failure: httpx.HTTPError) -> bool:
    if isinstance(failure, httpx.HTTPStatusError):
        return failure.response.status_code in RETRYABLE_HTTP_STATUS_CODES
    return isinstance(failure, httpx.TransportError)


def _request_within_pace(url: str) -> httpx.Response:
    """Retry a busy server at the normal pace, and slow down only when this caller is refused."""
    busy_attempts = 0
    throttled_attempts = 0
    while True:
        _rate_limiter.wait()
        request_started_at = time.monotonic()
        try:
            response = get_with_backoff(
                url,
                headers={"User-Agent": METADATA_SOURCE_USER_AGENT},
                timeout=REQUEST_TIMEOUT_SECONDS,
                max_retries=1,
            )
        except httpx.HTTPError as failure:
            if not _is_retryable(failure):
                raise
            _log_refusal(failure)
            if _is_server_busy(failure):
                busy_attempts += 1
                if busy_attempts >= MAXIMUM_ATTEMPTS_WHEN_SERVER_BUSY:
                    raise MusicBrainzBusy() from failure
                time.sleep(parse_retry_after_seconds(failure.response.headers.get("Retry-After")) or 0.0)
                continue
            _rate_limiter.record_failure()
            throttled_attempts += 1
            if throttled_attempts >= MAXIMUM_ATTEMPTS_WHEN_THROTTLED:
                raise
            requested_pause_seconds = 0.0
            if isinstance(failure, httpx.HTTPStatusError):
                requested_pause_seconds = (
                    parse_retry_after_seconds(failure.response.headers.get("Retry-After")) or 0.0
                )
            backoff_seconds = FIRST_THROTTLE_PAUSE_SECONDS * 2 ** (throttled_attempts - 1)
            time.sleep(max(requested_pause_seconds, backoff_seconds))
            continue
        _rate_limiter.record_response_time(time.monotonic() - request_started_at)
        _rate_limiter.record_success()
        return response


def _get(url: str) -> dict:
    cached_body = _response_cache.get(url)
    if cached_body is not None:
        return json.loads(cached_body)
    response = _request_within_pace(url)
    payload = response.json()
    _response_cache.put(url, response.content)
    return payload


def _artist_credit_names(artist_credit: list[dict]) -> list[str]:
    names = []
    for credit in artist_credit:
        credit_name = credit.get("name")
        if credit_name:
            names.append(credit_name)
        artist_name = (credit.get("artist") or {}).get("name")
        if artist_name:
            names.append(artist_name)
    return names


def _artist_credit_display(artist_credit: list[dict]) -> str:
    return ", ".join(credit["name"] for credit in artist_credit if credit.get("name"))


def _artist_credit_matches(artist_credit: list[dict], main_artists: list[str]) -> bool:
    normalized_credit = " ".join(normalize_name(name) for name in _artist_credit_names(artist_credit))
    if not normalized_credit:
        return False
    for artist in main_artists:
        normalized_artist = normalize_name(artist)
        if normalized_artist and re.search(rf"(?<!\w){re.escape(normalized_artist)}(?!\w)", normalized_credit):
            return True
    return False


def _top_scored_release_groups(release_groups: list[dict]) -> list[dict]:
    if not release_groups:
        return []
    top_score = max(release_group.get("score", 0) for release_group in release_groups)
    return [
        release_group for release_group in release_groups if release_group.get("score", 0) == top_score
    ]


def _is_original_track_release_group(release_group: dict) -> bool:
    secondary_types = set(release_group.get("secondary-types") or [])
    return not secondary_types.intersection(EXCLUDED_RELEASE_SECONDARY_TYPES)


def _title_matches(candidate_title: str, song_title: str) -> bool:
    candidate = normalize_name(candidate_title)
    song = normalize_name(song_title)
    if not candidate or not song:
        return False
    if candidate == song:
        return True
    title_prefix = f"{song} "
    if not candidate.startswith(title_prefix):
        return False
    suffix_words = candidate[len(title_prefix) :].split()
    if not suffix_words:
        return False
    first_suffix_word = suffix_words[0]
    return first_suffix_word in TITLE_VERSION_MARKERS


def _recording_matches(recording: dict, title: str, main_artists: list[str]) -> bool:
    if recording.get("score", 0) < RECORDING_MIN_SCORE:
        return False
    if not _artist_credit_matches(recording.get("artist-credit", []), main_artists):
        return False
    disambiguation = str(recording.get("disambiguation") or "").lower()
    if any(term in disambiguation for term in EXCLUDED_RECORDING_DISAMBIGUATION_TERMS):
        return False
    return _title_matches(recording.get("title", ""), title)


def search_release_group(title: str, artist: str) -> dict:
    query = f'releasegroup:"{escape_lucene(title)}" AND artist:"{escape_lucene(artist)}"'
    url = (
        f"https://musicbrainz.org/ws/2/release-group/?query={quote(query)}"
        f"&fmt=json&limit={RELEASE_GROUP_SEARCH_LIMIT}"
    )
    return _get(url)


def search_recordings(title: str, artist: str) -> dict:
    query = f'recording:"{escape_lucene(title)}" AND artist:"{escape_lucene(artist)}"'
    url = (
        f"https://musicbrainz.org/ws/2/recording/?query={quote(query)}"
        f"&fmt=json&limit={RECORDING_SEARCH_LIMIT}"
    )
    return _get(url)


def select_best_release_group(release_groups: list[dict], prefer_type: str = "Single") -> dict | None:
    """Among top-scored release groups, prefer prefer_type and return the earliest dated group."""
    top_scored_groups = _top_scored_release_groups(release_groups)
    if not top_scored_groups:
        return None

    preferred_type_groups = [
        release_group for release_group in top_scored_groups if release_group.get("primary-type") == prefer_type
    ]
    candidate_groups = preferred_type_groups or top_scored_groups

    dated_groups = [release_group for release_group in candidate_groups if release_group.get("first-release-date")]
    if dated_groups:
        return min(dated_groups, key=lambda release_group: release_group["first-release-date"])
    first_candidate = candidate_groups[0]
    return first_candidate


def _candidates_from_groups(release_groups: list[dict], query_label: str) -> list[MusicBrainzCandidate]:
    return [
        MusicBrainzCandidate(
            query=query_label,
            title=release_group.get("title"),
            artist=_artist_credit_display(release_group.get("artist-credit", [])),
            date=release_group.get("first-release-date"),
            type=release_group.get("primary-type"),
            score=release_group.get("score"),
        )
        for release_group in release_groups
    ]


def _track_candidates(title: str, main_artists: list[str]) -> list[MusicBrainzCandidate]:
    """Return top-scored original release-group candidates matching the main artists."""
    if not main_artists:
        return []
    first_main_artist = main_artists[0]
    release_groups = search_release_group(title, first_main_artist).get("release-groups", [])
    artist_matched_groups = [
        release_group
        for release_group in release_groups
        if _artist_credit_matches(release_group.get("artist-credit", []), main_artists)
    ]
    original_groups = [
        release_group
        for release_group in artist_matched_groups
        if _is_original_track_release_group(release_group)
    ]
    return _candidates_from_groups(_top_scored_release_groups(original_groups), TRACK_QUERY)


def _album_candidates(title: str, main_artists: list[str]) -> list[MusicBrainzCandidate]:
    """Find parent album candidates via recording search, dated by earliest containing release."""
    if not main_artists:
        return []
    first_main_artist = main_artists[0]
    recordings = search_recordings(title, first_main_artist).get("recordings", [])
    candidates_by_release_group: dict[str, MusicBrainzCandidate] = {}

    for recording in recordings:
        if not _recording_matches(recording, title, main_artists):
            continue
        recording_artist = _artist_credit_display(recording.get("artist-credit", []))
        for release in recording.get("releases", []):
            release_group = release.get("release-group") or {}
            if release.get("status") != "Official":
                continue
            primary_type = release_group.get("primary-type")
            if primary_type not in ALBUM_PRIMARY_TYPES:
                continue
            secondary_types = set(release_group.get("secondary-types") or [])
            if secondary_types.intersection(EXCLUDED_RELEASE_SECONDARY_TYPES):
                continue
            release_date = release.get("date")
            if not release_date:
                continue

            release_group_id = release_group.get("id") or f"{release_group.get('title')}|{primary_type}"
            existing_candidate = candidates_by_release_group.get(release_group_id)
            if existing_candidate is None:
                candidates_by_release_group[release_group_id] = MusicBrainzCandidate(
                    query=ALBUM_QUERY,
                    title=release_group.get("title") or release.get("title"),
                    artist=_artist_credit_display(release_group.get("artist-credit", [])) or recording_artist,
                    date=release_date,
                    type=primary_type,
                    score=recording.get("score"),
                )
            elif release_date < existing_candidate.date:
                existing_candidate.date = release_date

    candidates = sorted(candidates_by_release_group.values(), key=lambda candidate: candidate.date)
    return candidates[:CANDIDATES_TO_KEEP_PER_QUERY]


def search_recordings_by_words(title: str, artist: str) -> dict:
    """Search recording titles by words without phrase quotes to match non-Latin scripts."""
    words = " ".join(escape_lucene(word) for word in title.split())
    query = f'recording:({words}) AND artist:"{escape_lucene(artist)}"'
    return _get(f"https://musicbrainz.org/ws/2/recording/?query={quote(query)}&fmt=json&limit={RECORDING_SEARCH_LIMIT}")


def _transliterated_candidates(title: str, main_artists: list[str]) -> list[MusicBrainzCandidate]:
    """Match romanized titles against MusicBrainz pseudo-releases and date by earliest official release."""
    recordings = search_recordings_by_words(title, main_artists[0]).get("recordings", [])
    candidates = []
    for recording in recordings:
        if not _artist_credit_matches(recording.get("artist-credit", []), main_artists):
            continue
        disambiguation = str(recording.get("disambiguation") or "").lower()
        if any(term in disambiguation for term in EXCLUDED_RECORDING_DISAMBIGUATION_TERMS):
            continue
        releases = recording.get("releases", [])
        if not any(_title_matches(release.get("title", ""), title) for release in releases):
            continue
        official_dates = [
            release["date"]
            for release in releases
            if release.get("status") == OFFICIAL_STATUS
            and release.get("date")
            and (release.get("release-group") or {}).get("primary-type") in RELEASED_PRIMARY_TYPES
            and not set((release.get("release-group") or {}).get("secondary-types") or []).intersection(
                EXCLUDED_RELEASE_SECONDARY_TYPES)
        ]
        if official_dates:
            candidates.append(
                MusicBrainzCandidate(
                    query=TRACK_QUERY,
                    title=recording.get("title"),
                    artist=_artist_credit_display(recording.get("artist-credit", [])),
                    date=min(official_dates),
                    type="Recording",
                    score=recording.get("score"),
                )
            )
    return sorted(candidates, key=lambda candidate: candidate.date)[:CANDIDATES_TO_KEEP_PER_QUERY]


def search_or_raise(title: str, main_artists: list[str]) -> list[MusicBrainzCandidate]:
    """Query track release groups and recording parent albums, falling back to transliterated matches."""
    if not main_artists:
        return []
    candidates = _track_candidates(title, main_artists) + _album_candidates(title, main_artists)
    return candidates or _transliterated_candidates(title, main_artists)


def search(title: str, main_artists: list[str]) -> list[MusicBrainzCandidate]:
    """Run search_or_raise, reporting failures and returning an empty list instead of raising."""
    try:
        return search_or_raise(title, main_artists)
    except Exception as musicbrainz_error:
        report_source_failure(SOURCE_NAME, musicbrainz_error, title, " & ".join(main_artists))
        return []
