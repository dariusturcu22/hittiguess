"""Prompt builders for Wikipedia year extraction and four-source reconciliation."""

from app.metadata.candidates import (
    ALBUM_QUERY,
    TRACK_QUERY,
    DiscogsCandidate,
    MusicBrainzCandidate,
    WikidataCandidate,
    WikipediaEntry,
)
from app.metadata.untrusted_text import UNTRUSTED_TEXT_RULE, wrap_untrusted

_SHARED_TASK_INSTRUCTIONS = (
    "The response fields are enforced by a JSON schema, do not describe the JSON shape yourself."
)

# Prevent picking a literal title match over the earliest year in a source's list.
_EARLIEST_CANDIDATE_PER_SOURCE_RULE = (
    "- within a single source's own candidate list, that source's answer is the EARLIEST year among "
    "ALL of its candidates, not just whichever one candidate's title happens to match the song title "
    "most closely, a source can list many candidates (reissues, compilations, regional releases) and "
    "its true original is the earliest one, scan the whole list before deciding what that source says"
)

# Prevent favoring one source over others by reputation.
_NO_SOURCE_AUTHORITY_BIAS_RULE = (
    "- do not treat any one source, including MusicBrainz, as inherently more authoritative than the "
    "others by default, weigh how many candidates within and across sources actually agree on a year, "
    "not which source has the best general reputation"
)


def _format_musicbrainz_section(candidates: list[MusicBrainzCandidate]) -> str:
    lines = ["=== MUSICBRAINZ DATA ==="]
    track_candidates = [candidate for candidate in candidates if candidate.query == TRACK_QUERY]
    album_candidates = [candidate for candidate in candidates if candidate.query == ALBUM_QUERY]
    if not candidates:
        lines.append("(no candidates returned)")
    for label, group in (("Track query", track_candidates), ("Album query", album_candidates)):
        if not group:
            continue
        lines.append(f"{label}:")
        for candidate in group:
            lines.append(
                f"  - \"{candidate.title}\" by {candidate.artist} - "
                f"date: {candidate.date} - type: {candidate.type} - score: {candidate.score}/100"
            )
    return "\n".join(lines)


def _format_discogs_section(candidates: list[DiscogsCandidate]) -> str:
    lines = ["=== DISCOGS DATA ==="]
    track_candidates = [candidate for candidate in candidates if candidate.query == TRACK_QUERY]
    album_candidates = [candidate for candidate in candidates if candidate.query == ALBUM_QUERY]
    if not candidates:
        lines.append("(no candidates returned)")
    for label, group in (("Track query", track_candidates), ("Album query", album_candidates)):
        if not group:
            continue
        lines.append(f"{label}:")
        for candidate in group:
            lines.append(f"  - master \"{candidate.title}\" - year: {candidate.year}")
    return "\n".join(lines)


def _format_wikidata_section(candidates: list[WikidataCandidate]) -> str:
    lines = ["=== WIKIDATA DATA ==="]
    if not candidates:
        lines.append("(no candidates returned)")
    for candidate in candidates:
        lines.append(
            f"  - [{candidate.query}] {candidate.description} - publication date: {candidate.date}"
        )
    return "\n".join(lines)


def _format_wikipedia_extraction_section(extracted_year: int | None, confidence: str | None) -> str:
    """Format the pre-extracted Wikipedia year for the reconciliation prompt."""
    if extracted_year is None:
        return "=== WIKIPEDIA (extracted year) ===\n(no year could be extracted from the article)"
    return f"=== WIKIPEDIA (extracted year) ===\n  - {extracted_year} (extraction confidence: {confidence})"


def build_wikipedia_extraction_prompt(title: str, artist: str, entries: list[WikipediaEntry]) -> str:
    """Build the prompt that extracts a release year from Wikipedia lead-section entries."""
    if not entries:
        sections = "=== WIKIPEDIA ===\n(no article extract available)"
    else:
        sections = "\n\n".join(
            f"=== WIKIPEDIA ({entry.query} article: {entry.page_title!r}) ===\n{entry.extract}"
            for entry in entries
        )
    return (
        "You are a music metadata analyst. Extract the ORIGINAL release year for THIS SPECIFIC "
        "ARTIST'S version of the song named below from the Wikipedia article text. Answer "
        "ONLY based on what this text states, even if you believe you know the answer from other "
        "knowledge, your training knowledge is not a source for this task, the point is to test "
        "whether the text itself states it.\n\n"
        f"{UNTRUSTED_TEXT_RULE}\n\n"
        f"{wrap_untrusted(f'Title: {title}{chr(10)}Artist: {artist}')}\n\n"
        f"{wrap_untrusted(sections)}\n\n"
        "RULES:\n"
        "- release_year is the original release of THIS ARTIST'S version, never a reissue, remaster, "
        "chart-peak date, award date, or a different artist's earlier version of the same song\n"
        "- articles often cover a song's full history in one place: an earlier original by a "
        "different artist, a later cover that made it famous, live versions, remixes. If the text "
        "mentions more than one date for more than one artist, use the date that belongs to the "
        "artist given above, not the earliest date mentioned in the text, an earlier "
        "date for a DIFFERENT artist's version is not this answer\n"
        "- the answer is the earliest date this song itself was out: its single or EP, or the first "
        "album edition that contains it. When the song was on an album before it was released as "
        "a single, the album's date is the answer. When the song was only added to a later edition "
        "of an album (a reissue, re-release, deluxe or special edition), the original edition's "
        "date is not the answer; use the date of the edition or single that first contained it\n"
        "- if both a track article and an album article are given, use the album article's date "
        "only for an edition that the text says includes this song\n"
        "- if none of the given text states a release year for this specific artist's version, "
        "release_year should be null, do not fill it in from anything you already know about this song\n"
        "- confidence: high if the text states the date plainly and unambiguously for this artist's "
        "version, medium if you had to infer it from indirect phrasing, low if you're genuinely "
        "unsure the text supports your answer\n\n"
        f"{_SHARED_TASK_INSTRUCTIONS}"
    )


def build_four_sources_prompt(
    title: str,
    artist: str,
    musicbrainz_candidates: list[MusicBrainzCandidate],
    discogs_candidates: list[DiscogsCandidate],
    wikidata_candidates: list[WikidataCandidate],
    wikipedia_extracted_year: int | None,
    wikipedia_extraction_confidence: str | None,
) -> str:
    song_section = f"Title: {title}\nArtist: {artist}"
    source_sections = "\n\n".join(
        [
            _format_musicbrainz_section(musicbrainz_candidates),
            _format_discogs_section(discogs_candidates),
            _format_wikidata_section(wikidata_candidates),
            _format_wikipedia_extraction_section(wikipedia_extracted_year, wikipedia_extraction_confidence),
        ]
    )
    return (
        "You are a music metadata analyst. Determine the correct ORIGINAL release year for this "
        "song using every source below.\n\n"
        f"{UNTRUSTED_TEXT_RULE}\n\n"
        f"{wrap_untrusted(song_section)}\n\n"
        f"{wrap_untrusted(source_sections)}\n\n"
        "RULES:\n"
        "- release_year is the earliest date this artist's song itself was out: its single or EP, or "
        "the first album edition that contains it, never a reissue, remaster, or compilation's date. "
        "When the song was on an album before its single, the album's year is the answer; when it was "
        "only added to a later edition of an album (a reissue, re-release, or deluxe edition), the "
        "original edition's year is not\n"
        "- an earlier year that only one source reports is weak evidence, it is often a bootleg, promo "
        "compilation, wrong date, or the original edition of an album that did not yet include the song; "
        "prefer an earlier year only when a second source supports it\n"
        f"{_EARLIEST_CANDIDATE_PER_SOURCE_RULE}\n"
        f"{_NO_SOURCE_AUTHORITY_BIAS_RULE}\n"
        "- If sources agree, that's your answer\n"
        "- If sources disagree, explain in your reasoning which one you trusted and why, don't just "
        "average or pick arbitrarily\n"
        "- If a source found nothing, say so, that's not the same as it disagreeing\n"
        "- If every source came up empty or unusable, release_year should be null, don't invent a year\n"
        "- confidence: high if sources agree or the disagreement is trivially resolved, medium if you "
        "had to make a real judgment call between conflicting sources, low if the data is too thin or "
        "contradictory to be confident\n\n"
        f"{_SHARED_TASK_INSTRUCTIONS}"
    )


