"""The release evidence each metadata source returns. The field names are the wire format
core stores and sends back for reconciliation."""

from pydantic import BaseModel, SerializerFunctionWrapHandler, model_serializer

YEAR_DIGIT_COUNT = 4
DATE_SIGN_CHARACTERS = "+-"
TRACK_QUERY = "track"
ALBUM_QUERY = "album"


class SourceCandidate(BaseModel):
    """query names the lookup that found the candidate: the track or its parent album."""

    query: str | None = None

    @property
    def release_year(self) -> int | None:
        return None


class DatedCandidate(SourceCandidate):
    date: str | None = None

    @property
    def release_year(self) -> int | None:
        if not self.date:
            return None
        year_digits = self.date.lstrip(DATE_SIGN_CHARACTERS)[:YEAR_DIGIT_COUNT]
        return int(year_digits) if year_digits.isdigit() else None


class MusicBrainzCandidate(DatedCandidate):
    title: str | None = None
    artist: str | None = None
    type: str | None = None
    score: int | None = None


class WikidataCandidate(DatedCandidate):
    entity_id: str | None = None
    description: str | None = None


class DiscogsCandidate(SourceCandidate):
    """kind is set for candidates grouped under a Discogs master and left out for loose releases."""

    title: str | None = None
    year: int | None = None
    kind: str | None = None

    @property
    def release_year(self) -> int | None:
        return self.year

    @model_serializer(mode="wrap")
    def _omit_missing_kind(self, handler: SerializerFunctionWrapHandler):
        fields = handler(self)
        if self.kind is None:
            fields.pop("kind", None)
        return fields


class WikipediaEntry(BaseModel):
    """The lead section of one Wikipedia article about the track or its album."""

    query: str | None = None
    page_title: str | None = None
    extract: str | None = None
