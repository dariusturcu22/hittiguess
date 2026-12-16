from app.config import settings
from app.metadata.candidates import WikipediaEntry
from app.metadata.sources.mediawiki import MediaWikiClient
from app.metadata.sources.pace_state import STAGE_WIKIPEDIA
from app.observability.error_reporting import report_source_failure

SOURCE_NAME = "wikipedia"
API_URL = "https://en.wikipedia.org/w/api.php"
SEARCH_RESULT_LIMIT = 5
EXTRACT_CHARACTER_LIMIT = 4000  # Cap prompt size for long lead sections.

_SONG_DISAMBIGUATOR_KEYWORDS = ("song", "single")
_ALBUM_DISAMBIGUATOR_KEYWORDS = ("album", "ep")


_wiki = MediaWikiClient(
    API_URL, STAGE_WIKIPEDIA, lambda: (settings.wikipedia_bot_username, settings.wikipedia_bot_password)
)


def search_page(title: str, artist: str) -> dict:
    """Search Wikipedia with title and artist to disambiguate matching pages."""
    return _wiki.get(
        {
            "action": "query",
            "list": "search",
            "srsearch": f"{title} {artist} song",
            "format": "json",
            "srlimit": SEARCH_RESULT_LIMIT,
        }
    )


def select_best_page(search_results: list[dict], title: str, artist: str, query_type: str = "track") -> dict | None:
    """Prefer song/single pages for track queries and album/ep pages for album queries.

    Falls back to the top search result when no page title contains the query title.
    """
    if not search_results:
        return None

    preferred_keywords = _SONG_DISAMBIGUATOR_KEYWORDS if query_type == "track" else _ALBUM_DISAMBIGUATOR_KEYWORDS
    avoided_keywords = _ALBUM_DISAMBIGUATOR_KEYWORDS if query_type == "track" else _SONG_DISAMBIGUATOR_KEYWORDS

    title_lower = title.lower()
    title_matching_results = [result for result in search_results if title_lower in result["title"].lower()]
    if not title_matching_results:
        return search_results[0]

    for result in title_matching_results:
        result_title_lower = result["title"].lower()
        if any(keyword in result_title_lower for keyword in preferred_keywords):
            return result

    for result in title_matching_results:
        result_title_lower = result["title"].lower()
        is_avoided_type = any(keyword in result_title_lower for keyword in avoided_keywords)
        is_bare_artist_page = result_title_lower == artist.lower()
        if not is_avoided_type and not is_bare_artist_page:
            return result

    return title_matching_results[0]


def get_lead_extract(page_title: str) -> str | None:
    """Fetch the plain-text lead section for a Wikipedia page, capped at EXTRACT_CHARACTER_LIMIT."""
    data = _wiki.get(
        {
            "action": "query",
            "prop": "extracts",
            "exintro": 1,
            "explaintext": 1,
            "titles": page_title,
            "format": "json",
        }
    )
    pages = data.get("query", {}).get("pages", {})
    for page in pages.values():
        extract = page.get("extract")
        if extract:
            return extract[:EXTRACT_CHARACTER_LIMIT]
    return None


def _find_and_extract(query_title: str, artist: str, query_label: str) -> WikipediaEntry | None:
    search_results = search_page(query_title, artist).get("query", {}).get("search", [])
    selected = select_best_page(search_results, query_title, artist, query_type=query_label)
    if selected is None:
        return None
    extract = get_lead_extract(selected["title"])
    if extract is None:
        return None
    return WikipediaEntry(query=query_label, page_title=selected["title"], extract=extract)


def search_or_raise(title: str, artist: str, album: str | None = None) -> list[WikipediaEntry]:
    """Fetch lead-section prose for the track and optional parent album; raises on request error."""
    entries = []

    track_entry = _find_and_extract(title, artist, "track")
    if track_entry:
        entries.append(track_entry)

    if album:
        album_entry = _find_and_extract(album, artist, "album")
        if album_entry:
            entries.append(album_entry)

    return entries


def search(title: str, artist: str, album: str | None = None) -> list[WikipediaEntry]:
    """Run search_or_raise, reporting failures and returning an empty list instead of raising."""
    try:
        return search_or_raise(title, artist, album)
    except Exception as wikipedia_error:
        report_source_failure(SOURCE_NAME, wikipedia_error, title, artist)
        return []
