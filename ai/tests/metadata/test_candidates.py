"""The typed candidates keep the wire shape core stores and the text the prompts carry."""

import pytest

from app.metadata.candidates import DiscogsCandidate, MusicBrainzCandidate, WikidataCandidate, WikipediaEntry
from app.metadata.prompts import build_four_sources_prompt, build_wikipedia_extraction_prompt
from app.metadata.stages.schemas import ReconcileStageRequest

MUSICBRAINZ_WIRE = {
    "query": "track", "title": "Song", "artist": "Artist", "date": "1999-05-01", "type": "Single", "score": 100,
}
DISCOGS_MASTER_WIRE = {"query": "track", "title": "Song", "year": 1999, "kind": "single"}
DISCOGS_LOOSE_WIRE = {"query": "track", "title": "Artist - Song", "year": 2001}
WIKIDATA_WIRE = {"query": "album", "entity_id": "Q2", "description": None, "date": None}
WIKIPEDIA_WIRE = {"query": "track", "page_title": "Song (song)", "extract": "Released in 1999."}


@pytest.mark.parametrize(
    ("model", "wire"),
    [
        (MusicBrainzCandidate, MUSICBRAINZ_WIRE),
        (DiscogsCandidate, DISCOGS_MASTER_WIRE),
        (DiscogsCandidate, DISCOGS_LOOSE_WIRE),
        (WikidataCandidate, WIKIDATA_WIRE),
        (WikipediaEntry, WIKIPEDIA_WIRE),
    ],
)
def test_a_stored_candidate_round_trips_unchanged(model, wire):
    assert model.model_validate(wire).model_dump() == wire


@pytest.mark.parametrize(
    ("candidate", "expected_year"),
    [
        (MusicBrainzCandidate(date="1999-05-01"), 1999),
        (WikidataCandidate(date="+2010-00-00T00:00:00Z"), 2010),
        (WikidataCandidate(date=None), None),
        (MusicBrainzCandidate(date=""), None),
        (DiscogsCandidate(year=2003), 2003),
        (DiscogsCandidate(), None),
    ],
)
def test_release_year(candidate, expected_year):
    assert candidate.release_year == expected_year


def test_a_reconcile_request_parses_stored_candidates_into_models():
    request = ReconcileStageRequest.model_validate({
        "title": "Song",
        "artists": ["Artist"],
        "color": "8B5CF6",
        "video": {"videoTitle": "Song", "channelTitle": "Artist", "categoryId": "10"},
        "musicbrainzCandidates": [MUSICBRAINZ_WIRE],
        "discogsCandidates": [DISCOGS_LOOSE_WIRE],
        "wikidataCandidates": [WIKIDATA_WIRE],
        "wikipediaCandidates": [WIKIPEDIA_WIRE],
    })

    assert request.musicbrainz_candidates == [MusicBrainzCandidate(**MUSICBRAINZ_WIRE)]
    assert request.discogs_candidates == [DiscogsCandidate(**DISCOGS_LOOSE_WIRE)]
    assert request.wikidata_candidates == [WikidataCandidate(**WIKIDATA_WIRE)]
    assert request.wikipedia_candidates == [WikipediaEntry(**WIKIPEDIA_WIRE)]


def test_prompts_carry_each_candidate_field():
    reconciliation_prompt = build_four_sources_prompt(
        "Song",
        "Artist",
        [MusicBrainzCandidate(**MUSICBRAINZ_WIRE)],
        [DiscogsCandidate(**DISCOGS_MASTER_WIRE)],
        [WikidataCandidate(**WIKIDATA_WIRE)],
        None,
        None,
    )
    extraction_prompt = build_wikipedia_extraction_prompt("Song", "Artist", [WikipediaEntry(**WIKIPEDIA_WIRE)])

    assert '  - "Song" by Artist - date: 1999-05-01 - type: Single - score: 100/100' in reconciliation_prompt
    assert '  - master "Song" - year: 1999' in reconciliation_prompt
    assert "  - [album] None - publication date: None" in reconciliation_prompt
    assert "=== WIKIPEDIA (track article: 'Song (song)') ===\nReleased in 1999." in extraction_prompt
