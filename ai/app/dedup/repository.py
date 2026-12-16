from pgvector import Vector

from app.dedup.database import core_db_client
from app.dedup.schemas import VerifiedSongMatch

VERIFICATION_STATUS_VERIFIED = "VERIFIED"

# A filtered HNSW scan keeps reading the index until a row passes the filters.
_ENABLE_ITERATIVE_SCAN_QUERY = "SET LOCAL hnsw.iterative_scan = strict_order"

# The nearest song is chosen in the subquery, ordered by the bare distance operator, so the
# vector index can serve it. Artists are read for that one song only.
_FIND_BEST_VERIFIED_MATCH_QUERY = """
    SELECT nearest.id AS id,
           ARRAY(SELECT name FROM song_artists
               WHERE song_id = nearest.id AND role = 'MAIN' ORDER BY display_order) AS main_artists,
           ARRAY(SELECT name FROM song_artists
               WHERE song_id = nearest.id AND role = 'FEATURED' ORDER BY display_order) AS featured_artists,
           nearest.title AS title,
           nearest.release_year AS release_year,
           nearest.color AS color,
           nearest.confidence AS confidence,
           nearest.cosine_distance AS cosine_distance
    FROM (
        SELECT s.id, s.title, s.release_year, s.color, s.confidence,
               s.embedding <=> :query_embedding AS cosine_distance
        FROM songs s
        WHERE s.verification_status = :verified_status AND s.embedding IS NOT NULL
          AND EXISTS (SELECT FROM song_artists WHERE song_artists.song_id = s.id)
          AND (CAST(:excluded_youtube_id AS VARCHAR) IS NULL OR (
              s.youtube_id IS DISTINCT FROM :excluded_youtube_id
              AND NOT EXISTS (
                  SELECT FROM alternate_youtube_ids alternate
                  WHERE alternate.song_id = s.id AND alternate.youtube_id = :excluded_youtube_id)))
        ORDER BY s.embedding <=> :query_embedding
        LIMIT 1
    ) AS nearest
"""

_STORE_VERIFIED_SONG_EMBEDDING_QUERY = """
    UPDATE songs
    SET embedding = :embedding
    WHERE id = :song_id AND verification_status = :verified_status
"""


def _rows_as_dicts(connection, rows) -> list[dict]:
    column_names = [column["name"] for column in connection.columns]
    return [dict(zip(column_names, row)) for row in rows]


def find_best_verified_match(
    embedding: list[float], excluded_youtube_id: str | None = None
) -> VerifiedSongMatch | None:
    """Find the closest verified song by cosine distance, excluding excluded_youtube_id."""
    with core_db_client.connection() as connection:
        connection.run("BEGIN")
        connection.run(_ENABLE_ITERATIVE_SCAN_QUERY)
        rows = connection.run(
            _FIND_BEST_VERIFIED_MATCH_QUERY,
            query_embedding=Vector(embedding),
            verified_status=VERIFICATION_STATUS_VERIFIED,
            excluded_youtube_id=excluded_youtube_id,
        )
        matching_rows = _rows_as_dicts(connection, rows)
        connection.run("COMMIT")

    if not matching_rows:
        return None

    (best_match_row,) = matching_rows
    return VerifiedSongMatch(**best_match_row)


def store_verified_song_embedding(song_id: int, embedding: list[float]) -> None:
    """Store an embedding on a verified song row; no-op for unverified rows."""
    with core_db_client.connection() as connection:
        connection.run(
            _STORE_VERIFIED_SONG_EMBEDDING_QUERY,
            embedding=Vector(embedding),
            song_id=song_id,
            verified_status=VERIFICATION_STATUS_VERIFIED,
        )
