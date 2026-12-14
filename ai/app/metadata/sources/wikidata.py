import re
import time
from functools import lru_cache

import httpx

from app.config import settings
from app.metadata.sources.http_retry import get_with_backoff
from app.metadata.sources.pace_state import STAGE_WIKIDATA, PaceWaitTooLong
from app.metadata.sources.pacing import PersistedRequestPacer
from app.metadata.sources.mediawiki_auth import build_authenticated_client
from app.metadata.sources.util import METADATA_SOURCE_USER_AGENT, contains_name, normalize_name, to_artist_list
from app.observability.error_reporting import report_source_failure

SOURCE_NAME = "wikidata"
API_URL = "https://www.wikidata.org/w/api.php"
REQUEST_TIMEOUT_SECONDS = 10.0
DEFAULT_SEARCH_LIMIT = 20  # Common titles need a wider window to include the song entity.
MAX_WIKIDATA_CANDIDATE_ATTEMPTS = 3

PUBLICATION_DATE_PROPERTY = "P577"
PART_OF_PROPERTY = "P361"
PERFORMER_PROPERTY = "P175"

# Wikimedia allows 10 requests/min anonymous and 200/min for authenticated accounts.
ANONYMOUS_LIMIT_PER_MINUTE = 10
AUTHENTICATED_LIMIT_PER_MINUTE = 200
RATE_LIMIT_TARGET_UTILIZATION = 0.67

_FALLBACK_KEYWORDS = ("song", "single")
_EXCLUDED_KEYWORDS = ("album", "ep", "record", "track", "recording")


def _description_matches_any_artist(description: str, main_artists: list[str]) -> bool:
    return any(contains_name(description, artist) for artist in main_artists)


def _description_matches_fallback(description: str, main_artists: list[str]) -> bool:
    normalized_description = normalize_name(description)
    if not normalized_description:
        return False

    has_song_or_single = any(
        re.search(rf"\b{re.escape(keyword)}\b", normalized_description)
        for keyword in _FALLBACK_KEYWORDS
    )
    if not has_song_or_single:
        return False

    has_excluded_keyword = any(
        re.search(rf"\b{re.escape(keyword)}\b", normalized_description)
        for keyword in _EXCLUDED_KEYWORDS
    )
    if has_excluded_keyword:
        return False

    by_matches = re.findall(r"\bby\s+(.+)", normalized_description)
    if by_matches:
        first_by_clause = by_matches[0]
        names_main_artist = any(contains_name(first_by_clause, artist) for artist in main_artists)
        if not names_main_artist:
            return False

    return True


def find_matching_candidates(matches: list[dict], main_artists: list[str]) -> list[dict]:
    main_artists = to_artist_list(main_artists)
    artist_matches = [
        match for match in matches
        if _description_matches_any_artist(match.get("description") or "", main_artists)
    ]
    fallback_matches = [
        match for match in matches
        if match not in artist_matches
        and _description_matches_fallback(match.get("description") or "", main_artists)
    ]
    return artist_matches + fallback_matches


@lru_cache(maxsize=1)
def _client() -> httpx.Client | None:
    return build_authenticated_client(API_URL, settings.wikidata_bot_username, settings.wikidata_bot_password)


def _delay_seconds() -> float:
    limit_per_minute = AUTHENTICATED_LIMIT_PER_MINUTE if _client() is not None else ANONYMOUS_LIMIT_PER_MINUTE
    return 60 / (limit_per_minute * RATE_LIMIT_TARGET_UTILIZATION)


_pacer = PersistedRequestPacer(STAGE_WIKIDATA)


def _get(params: dict) -> dict:
    _pacer.wait(_delay_seconds())
    request_started_at = time.monotonic()
    response = get_with_backoff(
        API_URL,
        params=params,
        headers={"User-Agent": METADATA_SOURCE_USER_AGENT},
        timeout=REQUEST_TIMEOUT_SECONDS,
        client=_client(),
    )
    _pacer.record_response_time(time.monotonic() - request_started_at)
    return response.json()


def search_entity(title: str, limit: int = DEFAULT_SEARCH_LIMIT) -> dict:
    """Search Wikidata entity labels by title only; wbsearchentities matches labels literally."""
    return _get(
        {
            "action": "wbsearchentities",
            "search": title,
            "language": "en",
            "type": "item",
            "format": "json",
            "limit": limit,
        }
    )


FULL_TEXT_SEARCH_LIMIT = 5
# Include "mul" because Wikidata stores many names under multilingual labels rather than "en".
LABEL_LANGUAGES = "en|mul"
ENGLISH_LANGUAGE = "en"
MULTILINGUAL_LANGUAGE = "mul"


def _english_text(values_by_language: dict) -> str | None:
    for language in (ENGLISH_LANGUAGE, MULTILINGUAL_LANGUAGE):
        value = values_by_language.get(language, {}).get("value")
        if value:
            return value
    return None
FIRST_MAIN_ARTIST_INDEX = 0


def search_song_full_text(title: str, main_artists: list[str]) -> list[dict]:
    """Search Wikidata labels and descriptions using the title and first main artist.

    Keeps only entities whose label matches the title after normalization.
    """
    query = f"{title} {main_artists[FIRST_MAIN_ARTIST_INDEX]}" if main_artists else title
    hits = _get({"action": "query", "list": "search", "srsearch": query,
                 "srlimit": FULL_TEXT_SEARCH_LIMIT, "format": "json"}).get("query", {}).get("search", [])
    entity_ids = [hit["title"] for hit in hits]
    if not entity_ids:
        return []
    entities = _get({"action": "wbgetentities", "ids": "|".join(entity_ids), "props": "labels|descriptions",
                     "languages": LABEL_LANGUAGES, "format": "json"}).get("entities", {})
    matches = []
    for entity_id in entity_ids:
        entity = entities.get(entity_id, {})
        label = _english_text(entity.get("labels", {}))
        if normalize_name(label) != normalize_name(title):
            continue
        description = _english_text(entity.get("descriptions", {}))
        matches.append({"id": entity_id, "label": label, "description": description})
    return matches


def get_entity(entity_id: str) -> dict:
    return _get(
        {
            "action": "wbgetentities",
            "ids": entity_id,
            "props": "labels|claims",
            "languages": LABEL_LANGUAGES,
            "format": "json",
        }
    )


def get_sitelinks_count(entity_id: str) -> int | None:
    """Return the Wikipedia sitelinks count for popularity scoring, or None on failure.

    Fetched separately because the sitelinks payload is large.
    """
    try:
        entity = _get({"action": "wbgetentities", "ids": entity_id, "props": "sitelinks", "format": "json"})["entities"][
            entity_id
        ]
    except PaceWaitTooLong:
        raise
    except Exception:
        return None
    sitelinks = entity.get("sitelinks")
    if not isinstance(sitelinks, dict):
        return None
    return len(sitelinks)


def pick_best_match(matches: list[dict], main_artists: list[str]) -> dict | None:
    """Select the top artist-matched candidate, falling back to an unambiguous song/single entry."""
    candidates = find_matching_candidates(matches, main_artists)
    return candidates[0] if candidates else None


def get_performer_ids(entity: dict) -> list[str]:
    claims = entity.get("claims", {})
    statements = claims.get(PERFORMER_PROPERTY, [])
    performer_ids = []
    for statement in statements:
        mainsnak = statement.get("mainsnak", {})
        if mainsnak.get("snaktype") == "value":
            datavalue = mainsnak.get("datavalue", {})
            value = datavalue.get("value")
            if isinstance(value, dict) and "id" in value:
                performer_ids.append(value["id"])
    return performer_ids


def get_performer_labels(performer_ids: list[str]) -> list[str]:
    if not performer_ids:
        return []
    response = _get(
        {
            "action": "wbgetentities",
            "ids": "|".join(performer_ids),
            "props": "labels",
            "languages": LABEL_LANGUAGES,
            "format": "json",
        }
    )
    entities = response.get("entities", {})
    labels = []
    for entity_id in performer_ids:
        entity = entities.get(entity_id, {})
        label = _english_text(entity.get("labels", {}))
        if label:
            labels.append(label)
    return labels


def _performer_matches_main_artist(performer_labels: list[str], main_artists: list[str]) -> bool:
    return any(
        contains_name(label, artist) or contains_name(artist, label)
        for label in performer_labels
        for artist in main_artists
    )


def _confirm_performer(entity: dict, main_artists: list[str]) -> bool:
    performer_ids = get_performer_ids(entity)
    if not performer_ids:
        return True
    performer_labels = get_performer_labels(performer_ids)
    if not performer_labels:
        return False
    return _performer_matches_main_artist(performer_labels, main_artists)


def extract_publication_date(entity: dict) -> str | None:
    """Return the earliest P577 publication date, preferring statements ranked 'preferred'."""
    claims = entity.get("claims", {})
    statements = claims.get(PUBLICATION_DATE_PROPERTY)
    if not statements:
        return None

    preferred_statements = [statement for statement in statements if statement.get("rank") == "preferred"]
    candidate_statements = preferred_statements or statements
    publication_times = [
        statement["mainsnak"]["datavalue"]["value"]["time"]
        for statement in candidate_statements
        if statement.get("mainsnak", {}).get("snaktype") == "value"
    ]
    return min(publication_times) if publication_times else None


def get_part_of(entity: dict) -> str | None:
    """Return the parent album entity id from P361 ('part of') when present."""
    claims = entity.get("claims", {})
    statements = claims.get(PART_OF_PROPERTY)
    if not statements:
        return None
    first_statement = statements[0]
    return first_statement["mainsnak"]["datavalue"]["value"]["id"]


def _resolve_candidate(entity_id: str, description: str | None, query_label: str) -> tuple[dict, dict]:
    entity = get_entity(entity_id)["entities"][entity_id]
    return {
        "query": query_label,
        "entity_id": entity_id,
        "description": description,
        "date": extract_publication_date(entity),
    }, entity


def search_or_raise(title: str, main_artists: list[str]) -> list[dict]:
    """Look up track and P361 parent album candidates after confirming P175 performers; raises on error."""
    main_artists = to_artist_list(main_artists)
    candidate_matches = find_matching_candidates(search_song_full_text(title, main_artists), main_artists)
    if not candidate_matches:
        matches = search_entity(title).get("search", [])
        candidate_matches = find_matching_candidates(matches, main_artists)
    if not candidate_matches:
        return []

    for match in candidate_matches[:MAX_WIKIDATA_CANDIDATE_ATTEMPTS]:
        track_candidate, track_entity = _resolve_candidate(match["id"], match.get("description"), "track")
        if not _confirm_performer(track_entity, main_artists):
            continue

        candidates = [track_candidate]
        album_entity_id = get_part_of(track_entity)
        if album_entity_id:
            album_candidate, _ = _resolve_candidate(album_entity_id, None, "album")
            candidates.append(album_candidate)

        return candidates

    return []


def search(title: str, main_artists: list[str]) -> list[dict]:
    """Run search_or_raise, reporting failures and returning an empty list instead of raising."""
    try:
        return search_or_raise(title, main_artists)
    except Exception as wikidata_error:
        artist_display = " & ".join(to_artist_list(main_artists))
        report_source_failure(SOURCE_NAME, wikidata_error, title, artist_display)
        return []
