"""The duplicate search reads the vector index and still returns what an exact search returns."""

import pytest

from app.dedup import repository
from app.dedup.database import core_db_client
from app.metadata.service import HIGH_CONFIDENCE_COSINE_DISTANCE_THRESHOLD

VECTOR_INDEX_NAME = "songs_embedding_hnsw_idx"
EMBEDDING_DIMENSIONS = 1536
# Large enough for the planner to prefer the vector index over a scan of the whole table.
CATALOG_SIZE = 3000
# More rows than one HNSW candidate list holds.
FILTERED_NEIGHBOUR_COUNT = 100
PROBE_SONG_IDS = (1, 17, 250, 999, 1500, 2718, CATALOG_SIZE)
NOISE_AMPLITUDE = 0.05
DISTANCE_TOLERANCE = 1e-6

# The search as written before the nearest song was chosen ahead of the artist join.
EXACT_REFERENCE_QUERY = """
    SELECT s.id AS id,
           COALESCE(array_agg(song_artists.name ORDER BY song_artists.display_order)
               FILTER (WHERE song_artists.role = 'MAIN'), '{}') AS main_artists,
           COALESCE(array_agg(song_artists.name ORDER BY song_artists.display_order)
               FILTER (WHERE song_artists.role = 'FEATURED'), '{}') AS featured_artists,
           s.title AS title,
           s.release_year AS release_year,
           s.color AS color,
           s.confidence AS confidence,
           s.embedding <=> :query_embedding AS cosine_distance
    FROM songs s
    JOIN song_artists ON song_artists.song_id = s.id
    WHERE s.verification_status = :verified_status AND s.embedding IS NOT NULL
      AND (CAST(:excluded_youtube_id AS VARCHAR) IS NULL OR (
          s.youtube_id IS DISTINCT FROM :excluded_youtube_id
          AND NOT EXISTS (
              SELECT FROM alternate_youtube_ids alternate
              WHERE alternate.song_id = s.id AND alternate.youtube_id = :excluded_youtube_id)))
    GROUP BY s.id
    ORDER BY cosine_distance ASC
    LIMIT 1
"""


def _run(query, **parameters):
    with core_db_client.connection() as connection:
        return connection.run(query, **parameters)


def _noisy_copy(song_id, *, verification_status="VERIFIED", copies=1, noise=NOISE_AMPLITUDE, with_artists=True):
    """Insert songs whose embeddings sit close to the given song's embedding."""
    rows = _run(
        """
        INSERT INTO songs (title, release_year, verification_status, embedding)
        SELECT 'copy', 2001, :verification_status,
            (SELECT array_agg(component + (random() - 0.5) * CAST(:noise AS DOUBLE PRECISION) ORDER BY position)
             FROM unnest(CAST(original.embedding AS REAL[])) WITH ORDINALITY
                 AS components(component, position))::vector
        FROM songs original, generate_series(1, CAST(:copies AS INTEGER)) AS copy_number
        WHERE original.id = :song_id
        RETURNING id
        """,
        song_id=song_id,
        verification_status=verification_status,
        copies=copies,
        noise=noise,
    )
    inserted_ids = [inserted_id for (inserted_id,) in rows]
    if with_artists:
        for inserted_id in inserted_ids:
            _run(
                "INSERT INTO song_artists (song_id, name, role, display_order) VALUES (:song_id, 'Copy', 'MAIN', 0)",
                song_id=inserted_id,
            )
    return inserted_ids


def _embedding_of(song_id):
    ((embedding,),) = _run("SELECT embedding FROM songs WHERE id = :song_id", song_id=song_id)
    return embedding.to_list()


def _exact_match(embedding, excluded_youtube_id):
    with core_db_client.connection() as connection:
        rows = connection.run(
            EXACT_REFERENCE_QUERY,
            query_embedding=repository.Vector(embedding),
            verified_status=repository.VERIFICATION_STATUS_VERIFIED,
            excluded_youtube_id=excluded_youtube_id,
        )
        (row,) = repository._rows_as_dicts(connection, rows)
    return row


def _plan_of(query, embedding):
    with core_db_client.connection() as connection:
        connection.run("BEGIN")
        connection.run(repository._ENABLE_ITERATIVE_SCAN_QUERY)
        rows = connection.run(
            f"EXPLAIN {query}",
            query_embedding=repository.Vector(embedding),
            verified_status=repository.VERIFICATION_STATUS_VERIFIED,
            excluded_youtube_id="unused-video",
        )
        connection.run("COMMIT")
    return "\n".join(line for (line,) in rows)


@pytest.fixture
def catalog():
    _run(
        """
        INSERT INTO songs (title, release_year, color, verification_status, confidence, youtube_id, embedding)
        SELECT 'song ' || number, 2000, '8B5CF6', 'VERIFIED', 'high', 'video-' || number,
            (SELECT array_agg(random() * 2 - 1) FROM generate_series(1, CAST(:dimensions AS INTEGER))
             WHERE number = number)::vector
        FROM generate_series(1, CAST(:catalog_size AS INTEGER)) AS number
        """,
        dimensions=EMBEDDING_DIMENSIONS,
        catalog_size=CATALOG_SIZE,
    )
    _run("""
        INSERT INTO song_artists (song_id, name, role, display_order)
        SELECT id, 'second main ' || id, 'MAIN', 1 FROM songs
        UNION ALL SELECT id, 'first main ' || id, 'MAIN', 0 FROM songs
        UNION ALL SELECT id, 'guest ' || id, 'FEATURED', 2 FROM songs
    """)
    _run("ANALYZE")


def test_the_search_reads_the_vector_index_and_matches_like_an_exact_search(catalog):
    last_embedding = _embedding_of(PROBE_SONG_IDS[-1])
    assert VECTOR_INDEX_NAME in _plan_of(repository._FIND_BEST_VERIFIED_MATCH_QUERY, last_embedding)
    assert VECTOR_INDEX_NAME not in _plan_of(EXACT_REFERENCE_QUERY, last_embedding)

    for probe_song_id in PROBE_SONG_IDS:
        _noisy_copy(probe_song_id, verification_status="UNVERIFIED")
        _noisy_copy(probe_song_id, with_artists=False, noise=0.0)
        embedding = _embedding_of(probe_song_id)
        for excluded_youtube_id in (None, "new-video", f"video-{probe_song_id}"):
            expected_row = _exact_match(embedding, excluded_youtube_id)
            match = repository.find_best_verified_match(embedding, excluded_youtube_id=excluded_youtube_id)

            if expected_row["cosine_distance"] > HIGH_CONFIDENCE_COSINE_DISTANCE_THRESHOLD:
                # Past the threshold the caller discards the row, whichever one the index finds.
                assert match.cosine_distance > HIGH_CONFIDENCE_COSINE_DISTANCE_THRESHOLD
                continue
            assert match.model_dump(exclude={"cosine_distance"}) == {
                field: value for field, value in expected_row.items() if field != "cosine_distance"
            }
            assert match.cosine_distance == pytest.approx(expected_row["cosine_distance"], abs=DISTANCE_TOLERANCE)


def test_a_match_behind_many_filtered_neighbours_is_still_found(catalog):
    probe_song_id = PROBE_SONG_IDS[0]
    embedding = _embedding_of(probe_song_id)
    _noisy_copy(probe_song_id, verification_status="UNVERIFIED", copies=FILTERED_NEIGHBOUR_COUNT, noise=0.01)
    _run("UPDATE songs SET verification_status = 'UNVERIFIED' WHERE id = :song_id", song_id=probe_song_id)
    (match_id,) = _noisy_copy(probe_song_id, noise=0.2)
    _run("ANALYZE")
    # pgvector releases before 1.0 stop after one candidate list unless the query asks for more.
    ((database_name,),) = _run("SELECT current_database()")
    _run(f"ALTER DATABASE {database_name} SET hnsw.iterative_scan = off")
    core_db_client.close()
    try:
        assert repository.find_best_verified_match(embedding).id == match_id
    finally:
        _run(f"ALTER DATABASE {database_name} RESET hnsw.iterative_scan")
