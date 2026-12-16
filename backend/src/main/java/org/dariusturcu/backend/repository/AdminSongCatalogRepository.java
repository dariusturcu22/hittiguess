package org.dariusturcu.backend.repository;

import org.dariusturcu.backend.model.song.CatalogSongStatus;
import org.dariusturcu.backend.model.song.PendingImportOrigin;
import org.dariusturcu.backend.model.song.RecheckCandidateDTO;
import org.dariusturcu.backend.model.song.RecheckMonthDTO;
import org.dariusturcu.backend.model.song.VerificationStatus;
import org.springframework.beans.factory.annotation.Qualifier;
import org.dariusturcu.backend.pipeline.PipelineJobFailures;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Array;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;

/** Admin catalog query over songs and unlinked backlog items; release year 0 maps to null. */
@Repository
public class AdminSongCatalogRepository {

    private static final String ROW_KEY_SEPARATOR = ":";
    private static final String LIKE_ESCAPE_CHARACTER = "\\";
    private static final String LIKE_ANY_CHARACTERS = "%";
    private static final String LIKE_ANY_SINGLE_CHARACTER = "_";

    private static final String SONG_SEARCH_FILTER = """
            WHERE song.id IN (
                SELECT title_match.id FROM songs title_match WHERE title_match.title ILIKE ? ESCAPE '\\'
                UNION
                SELECT artist_match.song_id FROM song_artists artist_match WHERE artist_match.name ILIKE ? ESCAPE '\\'
                UNION
                SELECT youtube_match.id FROM songs youtube_match WHERE youtube_match.youtube_id = ?
            )
            """;
    private static final String QUEUE_SEARCH_FILTER = "AND queue.youtube_id = ?";
    private static final String NO_FILTER = "";

    private static final String CATALOG_ROWS = """
            WITH song_rows AS (
                SELECT
                    'song' AS row_kind,
                    song.id AS row_id,
                    song.id AS song_id,
                    song.youtube_id,
                    song.title,
                    NULLIF(song.release_year, 0) AS release_year,
                    song.proposed_release_year,
                    CASE
                        WHEN queue_facts.processing THEN 'PROCESSING'
                        WHEN queue_facts.pending THEN 'IN_QUEUE'
                        WHEN latest_queue_row.status = 'FAILED' THEN 'ERROR'
                        WHEN song.verification_status = 'VERIFIED' THEN 'VERIFIED'
                        ELSE 'NEEDS_REVIEW'
                    END AS catalog_status,
                    COALESCE(queue_facts.unfinished_recheck, false) AS unfinished_recheck,
                    COALESCE(queue_facts.finished_recheck, false) AS finished_recheck,
                    latest_queue_row.origin AS latest_origin,
                    (COALESCE(queue_facts.has_run, false)
                        OR EXISTS (SELECT 1 FROM pending_imports history
                            WHERE history.youtube_id = song.youtube_id
                              AND history.origin <> 'ADMIN_RECHECK')) AS has_pipeline_run,
                    COALESCE(queue_facts.admin_seeded, false) AS admin_seeded,
                    song.created_at,
                    added_by_user.username AS added_by_username
                FROM songs song
                LEFT JOIN users added_by_user ON added_by_user.id = song.added_by
                LEFT JOIN LATERAL (
                    SELECT
                        count(*) FILTER (WHERE queue.origin <> 'ADMIN_RECHECK') > 0 AS has_run,
                        bool_or(queue.status = 'PROCESSING') AS processing,
                        bool_or(queue.status = 'PENDING') AS pending,
                        bool_or(queue.origin IN ('FAST_TIER_RECHECK', 'USER_ADD_RECHECK')
                            AND queue.status <> 'DONE') AS unfinished_recheck,
                        bool_or(queue.origin IN ('FAST_TIER_RECHECK', 'USER_ADD_RECHECK')
                            AND queue.status = 'DONE') AS finished_recheck,
                        bool_or(queue.origin = 'ADMIN_SEED') AS admin_seeded
                    FROM pending_imports queue
                    WHERE queue.youtube_id = song.youtube_id
                ) queue_facts ON true
                LEFT JOIN LATERAL (
                    SELECT queue.origin, queue.status
                    FROM pending_imports queue
                    WHERE queue.youtube_id = song.youtube_id
                    ORDER BY queue.enqueued_at DESC, queue.id DESC
                    LIMIT 1
                ) latest_queue_row ON true
                %s
            ),
            queue_rows AS (
                SELECT DISTINCT ON (queue.youtube_id)
                    'import' AS row_kind,
                    queue.id AS row_id,
                    NULL::BIGINT AS song_id,
                    queue.youtube_id,
                    NULL::VARCHAR AS title,
                    NULL::INTEGER AS release_year,
                    NULL::INTEGER AS proposed_release_year,
                    CASE queue.status
                        WHEN 'PROCESSING' THEN 'PROCESSING'
                        WHEN 'PENDING' THEN 'IN_QUEUE'
                        ELSE 'ERROR'
                    END AS catalog_status,
                    false AS unfinished_recheck,
                    false AS finished_recheck,
                    queue.origin AS latest_origin,
                    true AS has_pipeline_run,
                    true AS admin_seeded,
                    min(queue.enqueued_at) OVER (PARTITION BY queue.youtube_id) AT TIME ZONE 'UTC' AS created_at,
                    NULL::VARCHAR AS added_by_username
                FROM pending_imports queue
                WHERE queue.status IN ('PENDING', 'PROCESSING', 'FAILED')
                  AND queue.origin = 'ADMIN_SEED'
                  AND NOT EXISTS (SELECT 1 FROM songs known_song WHERE known_song.youtube_id = queue.youtube_id)
                  %s
                ORDER BY queue.youtube_id,
                    CASE queue.status WHEN 'PROCESSING' THEN 0 WHEN 'PENDING' THEN 1 ELSE 2 END,
                    queue.enqueued_at DESC,
                    queue.id DESC
            ),
            catalog AS (
                SELECT * FROM song_rows
                UNION ALL
                SELECT * FROM queue_rows
            )
            """;

    private static final String PAGE_QUERY = CATALOG_ROWS + """
            SELECT page.*,
                ARRAY(
                    SELECT artist.name FROM song_artists artist
                    WHERE artist.song_id = page.song_id
                    ORDER BY artist.display_order
                ) AS artist_names
            FROM (
                SELECT * FROM catalog
                %s
                ORDER BY created_at DESC NULLS LAST, row_kind, row_id DESC
                LIMIT ? OFFSET ?
            ) page
            ORDER BY page.created_at DESC NULLS LAST, page.row_kind, page.row_id DESC
            """;
    private static final String STATUS_FILTER = "WHERE catalog_status = ?";
    private static final String PROPOSED_FILTER = "WHERE proposed_release_year IS NOT NULL";
    private static final String STATUS_AND_PROPOSED_FILTER = "WHERE catalog_status = ? AND proposed_release_year IS NOT NULL";

    private static final String COUNT_QUERY = CATALOG_ROWS + """
            SELECT catalog_status, count(*) AS row_count FROM catalog GROUP BY catalog_status
            """;
    private static final String COUNT_PROPOSED_QUERY = CATALOG_ROWS + """
            SELECT count(*) FROM catalog WHERE proposed_release_year IS NOT NULL
            """;

    private final JdbcTemplate core;

    private static final String PIPELINE_QUEUE_SOURCE = """
            (SELECT run.id, run.youtube_id, run.origin, run.created_at AT TIME ZONE 'UTC' AS enqueued_at,
                run.finished_at AS processed_at, run.provisional_year,
                (SELECT patient_year FROM pending_imports history
                    WHERE history.youtube_id = run.youtube_id AND history.origin = run.origin
                    AND history.enqueued_at >= run.created_at AT TIME ZONE 'UTC'
                    AND history.enqueued_at <= COALESCE(run.finished_at, now()) AT TIME ZONE 'UTC'
                    ORDER BY history.id DESC LIMIT 1) AS patient_year,
                (SELECT failure_reason FROM pipeline_jobs failure WHERE failure.run_id = run.id
                    AND failure.failure_reason IS NOT NULL AND """ + PipelineJobFailures.visibleCondition("failure") + """
                    ORDER BY failure.updated_at DESC LIMIT 1) AS failure_reason,
                CASE WHEN run.status = 'FAILED' THEN 'FAILED'
                    WHEN run.status = 'DONE' THEN 'DONE'
                    WHEN EXISTS (SELECT FROM pipeline_jobs job WHERE job.run_id = run.id AND job.status = 'IN_PROGRESS')
                        THEN 'PROCESSING' ELSE 'PENDING' END AS status
             FROM pipeline_runs run WHERE run.status <> 'CANCELLED')
            """;

    public static final String RECHECKABLE_SONG = "song.youtube_id IS NOT NULL AND song.youtube_id <> ''";
    public static final String SONG_IN_ACTIVE_GAME = """
            (EXISTS (SELECT FROM rounds WHERE rounds.song_id = song.id)
                OR EXISTS (SELECT FROM player_cards WHERE player_cards.song_id = song.id)
                OR EXISTS (SELECT FROM game_session_song_queue queue WHERE queue.song_id = song.id))""";
    private static final String LAST_CHECKED_AT = """
            COALESCE((SELECT max(run.finished_at) FROM pipeline_runs run
                WHERE run.youtube_id = song.youtube_id AND run.status = 'DONE'), song.created_at)""";
    private static final String UNKNOWN_MONTH = "unknown";
    /** The UTC month a song was last checked in, as yyyy-MM. */
    public static final String RECHECK_MONTH =
            "COALESCE(to_char((" + LAST_CHECKED_AT + ") AT TIME ZONE 'UTC', 'YYYY-MM'), '" + UNKNOWN_MONTH + "')";

    private static final String RECHECK_MONTHS_QUERY = """
            SELECT candidate.month, count(*) AS song_count,
                count(*) FILTER (WHERE candidate.in_active_game) AS locked_count
            FROM (SELECT %s AS month, %s AS in_active_game FROM songs song WHERE %s) candidate
            GROUP BY candidate.month
            ORDER BY NULLIF(candidate.month, '%s') DESC NULLS LAST
            """.formatted(RECHECK_MONTH, SONG_IN_ACTIVE_GAME, RECHECKABLE_SONG, UNKNOWN_MONTH);

    private static final String RECHECK_CANDIDATES_QUERY = """
            SELECT song.id, song.title, NULLIF(song.release_year, 0) AS release_year, song.verification_status,
                %s AS in_active_game,
                %s AS last_checked_at,
                ARRAY(SELECT artist.name FROM song_artists artist
                    WHERE artist.song_id = song.id ORDER BY artist.display_order) AS artist_names
            FROM songs song
            WHERE %s AND %s = ?
            ORDER BY last_checked_at DESC NULLS LAST, song.id DESC
            LIMIT ? OFFSET ?
            """.formatted(SONG_IN_ACTIVE_GAME, LAST_CHECKED_AT, RECHECKABLE_SONG, RECHECK_MONTH);

    private static final String COUNT_RECHECK_CANDIDATES_QUERY =
            "SELECT count(*) FROM songs song WHERE %s AND %s = ?".formatted(RECHECKABLE_SONG, RECHECK_MONTH);

    /** Months that hold songs to recheck, newest first, the undated songs last. */
    public List<RecheckMonthDTO> findRecheckMonths() {
        return core.query(RECHECK_MONTHS_QUERY, (resultSet, rowNumber) -> new RecheckMonthDTO(
                resultSet.getString("month"),
                resultSet.getLong("song_count"),
                resultSet.getLong("locked_count")));
    }

    public long countRecheckCandidates(String month) {
        Long count = core.queryForObject(COUNT_RECHECK_CANDIDATES_QUERY, Long.class, month);
        return count == null ? 0L : count;
    }

    /** One page of a month's songs with a YouTube ID, newest last check first. */
    public List<RecheckCandidateDTO> findRecheckCandidates(String month, int pageSize, long offset) {
        return core.query(RECHECK_CANDIDATES_QUERY, (resultSet, rowNumber) -> {
            OffsetDateTime lastCheckedAt = resultSet.getObject("last_checked_at", OffsetDateTime.class);
            return new RecheckCandidateDTO(
                    resultSet.getLong("id"),
                    resultSet.getString("title"),
                    artistNames(resultSet.getArray("artist_names")),
                    resultSet.getObject("release_year", Integer.class),
                    VerificationStatus.valueOf(resultSet.getString("verification_status")),
                    resultSet.getBoolean("in_active_game"),
                    lastCheckedAt == null ? null : lastCheckedAt.toInstant());
        }, month, pageSize, offset);
    }

    public AdminSongCatalogRepository(@Qualifier("coreJdbcTemplate") JdbcTemplate core) {
        this.core = core;
    }

    /**
     * Escapes LIKE wildcards and the escape character itself in user text, then wraps it so it
     * matches anywhere in the column.
     */
    public static String substringPattern(String searchText) {
        String escapedText = searchText
                .replace(LIKE_ESCAPE_CHARACTER, LIKE_ESCAPE_CHARACTER + LIKE_ESCAPE_CHARACTER)
                .replace(LIKE_ANY_CHARACTERS, LIKE_ESCAPE_CHARACTER + LIKE_ANY_CHARACTERS)
                .replace(LIKE_ANY_SINGLE_CHARACTER, LIKE_ESCAPE_CHARACTER + LIKE_ANY_SINGLE_CHARACTER);
        return LIKE_ANY_CHARACTERS + escapedText + LIKE_ANY_CHARACTERS;
    }

    public List<AdminCatalogRow> findPage(String searchText, CatalogSongStatus status, boolean proposedOnly, int pageSize, long offset) {
        return core.query(queueSource(PAGE_QUERY.formatted(songFilter(searchText), queueFilter(searchText),
                        filterClause(status, proposedOnly))), (resultSet, rowNumber) -> toRow(resultSet),
                pageParameters(searchText, status, pageSize, offset));
    }

    static String filterClause(CatalogSongStatus status, boolean filterProposed) {
        if (status != null && filterProposed) {
            return STATUS_AND_PROPOSED_FILTER;
        }
        if (status != null) {
            return STATUS_FILTER;
        }
        if (filterProposed) {
            return PROPOSED_FILTER;
        }
        return NO_FILTER;
    }

    public long countProposed(String searchText) {
        String sql = queueSource(COUNT_PROPOSED_QUERY.formatted(songFilter(searchText), queueFilter(searchText)));
        Long count = core.queryForObject(sql, Long.class, searchParameters(searchText).toArray());
        return count == null ? 0L : count;
    }

    static String pageSql(String searchText, CatalogSongStatus status) {
        return queueSource(PAGE_QUERY.formatted(songFilter(searchText), queueFilter(searchText),
                status == null ? NO_FILTER : STATUS_FILTER));
    }

    static Object[] pageParameters(String searchText, CatalogSongStatus status, int pageSize, long offset) {
        List<Object> parameters = new ArrayList<>(searchParameters(searchText));
        if (status != null) {
            parameters.add(status.name());
        }
        parameters.add(pageSize);
        parameters.add(offset);
        return parameters.toArray();
    }

    public Map<CatalogSongStatus, Long> countByStatus(String searchText) {
        Map<CatalogSongStatus, Long> counts = new EnumMap<>(CatalogSongStatus.class);
        Arrays.stream(CatalogSongStatus.values()).forEach(status -> counts.put(status, 0L));
        String sql = queueSource(COUNT_QUERY.formatted(songFilter(searchText), queueFilter(searchText)));
        core.query(sql, resultSet -> {
            counts.put(CatalogSongStatus.valueOf(resultSet.getString("catalog_status")),
                    resultSet.getLong("row_count"));
        }, searchParameters(searchText).toArray());
        return counts;
    }

    /** Queue rows waiting and being processed, across every origin. */
    public QueueCounts countQueue() {
        return core.queryForObject("""
                    SELECT count(*) FILTER (WHERE job.status = 'WAITING')
                            + (SELECT count(*) FROM song_embedding_queue) AS waiting,
                        count(*) FILTER (WHERE job.status = 'IN_PROGRESS') AS in_progress
                    FROM pipeline_jobs job JOIN pipeline_runs run ON run.id = job.run_id WHERE run.status = 'ACTIVE'
                    """, (row, number) -> new QueueCounts(row.getLong("waiting"), row.getLong("in_progress")));
    }

    public record QueueCounts(long waiting, long inProgress) {
    }

    private static String queueSource(String sql) {
        return sql.replace("pending_imports queue", PIPELINE_QUEUE_SOURCE + " queue");
    }

    public List<org.dariusturcu.backend.model.song.PendingImport> pipelineHistory(String youtubeId) {
        return core.query("SELECT * FROM " + PIPELINE_QUEUE_SOURCE + " queue WHERE youtube_id = ? ORDER BY id",
                (row, number) -> {
                    var history = new org.dariusturcu.backend.model.song.PendingImport();
                    history.setId(row.getLong("id"));
                    history.setYoutubeId(youtubeId);
                    history.setOrigin(PendingImportOrigin.valueOf(row.getString("origin")));
                    history.setStatus(org.dariusturcu.backend.model.song.PendingImportStatus.valueOf(row.getString("status")));
                    history.setEnqueuedAt(row.getObject("enqueued_at", java.time.LocalDateTime.class)
                            .toInstant(java.time.ZoneOffset.UTC));
                    var processedAt = row.getTimestamp("processed_at");
                    history.setProcessedAt(processedAt == null ? null : processedAt.toInstant());
                    history.setProvisionalYear(row.getObject("provisional_year", Integer.class));
                    history.setPatientYear(row.getObject("patient_year", Integer.class));
                    history.setFailureReason(row.getString("failure_reason"));
                    return history;
                }, youtubeId);
    }

    private static String songFilter(String searchText) {
        return searchText == null ? NO_FILTER : SONG_SEARCH_FILTER;
    }

    private static String queueFilter(String searchText) {
        return searchText == null ? NO_FILTER : QUEUE_SEARCH_FILTER;
    }

    private static List<Object> searchParameters(String searchText) {
        if (searchText == null) {
            return List.of();
        }
        String pattern = substringPattern(searchText);
        return List.of(pattern, pattern, searchText, searchText);
    }

    private static AdminCatalogRow toRow(ResultSet resultSet) throws SQLException {
        String latestOrigin = resultSet.getString("latest_origin");
        OffsetDateTime createdAt = resultSet.getObject("created_at", OffsetDateTime.class);
        return new AdminCatalogRow(
                resultSet.getString("row_kind") + ROW_KEY_SEPARATOR + resultSet.getLong("row_id"),
                resultSet.getObject("song_id", Long.class),
                resultSet.getString("youtube_id"),
                resultSet.getString("title"),
                artistNames(resultSet.getArray("artist_names")),
                resultSet.getObject("release_year", Integer.class),
                resultSet.getObject("proposed_release_year", Integer.class),
                CatalogSongStatus.valueOf(resultSet.getString("catalog_status")),
                resultSet.getBoolean("unfinished_recheck"),
                resultSet.getBoolean("finished_recheck"),
                latestOrigin == null ? null : PendingImportOrigin.valueOf(latestOrigin),
                resultSet.getBoolean("has_pipeline_run"),
                resultSet.getBoolean("admin_seeded"),
                createdAt == null ? null : createdAt.toInstant(),
                resultSet.getString("added_by_username"));
    }

    private static List<String> artistNames(Array artistNames) throws SQLException {
        if (artistNames == null) {
            return List.of();
        }
        return List.of((String[]) artistNames.getArray());
    }
}
