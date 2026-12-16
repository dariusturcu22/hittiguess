package org.dariusturcu.backend.pipeline;

import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.exception.ResourceType;
import org.dariusturcu.backend.model.admin.PipelineControlResultDTO;
import org.dariusturcu.backend.model.admin.PipelineRunDTO;
import org.dariusturcu.backend.model.admin.ProposalBatchRequest;
import org.dariusturcu.backend.model.admin.ProposalBatchResultDTO;
import org.dariusturcu.backend.model.admin.SourceFindingDTO;
import org.dariusturcu.backend.model.admin.RecheckSongsRequest;
import org.dariusturcu.backend.model.admin.UpdateCatalogSongRequest;
import org.dariusturcu.backend.model.song.PendingImportOrigin;
import org.dariusturcu.backend.repository.AdminSongCatalogRepository;
import org.dariusturcu.backend.model.song.VerificationStatus;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.Year;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Objects;
import java.util.stream.Stream;

@Service
public class AdminSongPipelineService {
    public record Findings(List<SourceFindingDTO> sources, String reviewReason) { }
    record CatalogSongRow(String youtubeId, Integer releaseYear, String verificationStatus) { }
    private static final String SELECT_CATALOG_SONG = "SELECT youtube_id, release_year, verification_status FROM songs WHERE id = ?";
    private static final RowMapper<CatalogSongRow> CATALOG_SONG_ROW = (result, rowNumber) -> new CatalogSongRow(
            result.getString("youtube_id"), result.getObject("release_year", Integer.class), result.getString("verification_status"));
    static final int MINIMUM_YEAR = 1000;
    static final int MAXIMUM_PROPOSAL_BATCH_SIZE = ProposalBatchRequest.MAX_SONG_IDS;
    private static final String SONG_LOCK_PREFIX = "song-youtube-id:";
    private final JdbcTemplate core;
    private final PipelineJobRepository jobs;
    private final PipelineJobService engine;
    private final AdminPipelineService pipeline;
    private final ObjectMapper mapper;

    public AdminSongPipelineService(@Qualifier("coreJdbcTemplate") JdbcTemplate core, PipelineJobRepository jobs,
            PipelineJobService engine, AdminPipelineService pipeline, ObjectMapper mapper) {
        this.core = core; this.jobs = jobs; this.engine = engine; this.pipeline = pipeline; this.mapper = mapper;
    }

    public Findings findings(long songId) {
        String youtubeId = song(songId).youtubeId();
        List<Long> runIds = core.queryForList("SELECT id FROM pipeline_runs WHERE youtube_id = ? ORDER BY created_at DESC, id DESC LIMIT 1",
                Long.class, youtubeId);
        if (runIds.isEmpty()) { return new Findings(null, null); }
        List<PipelineJob> results = jobs.jobsOfRun(runIds.getFirst());
        List<SourceFindingDTO> sources = results.stream().map(job -> new SourceFindingDTO(job.stage(), job.status(),
                job.resultJson() == null ? null : mapper.readerForMapOf(Object.class).readValue(job.resultJson()), PipelineJobFailures.visibleReason(job))).toList();
        String reason = results.stream().filter(job -> job.stage() == PipelineStage.LLM_RECONCILIATION
                        || job.stage() == PipelineStage.YOUTUBE_METADATA).map(PipelineJob::resultJson)
                .filter(Objects::nonNull).map(mapper::readTree).map(this::reason)
                .filter(Objects::nonNull).findFirst().orElse(null);
        if (reason == null && results.stream().anyMatch(job -> job.stage() == PipelineStage.LLM_RECONCILIATION
                && job.status() == PipelineJobStatus.SKIPPED)) {
            reason = "MusicBrainz, Discogs, and Wikidata returned the same earliest year.";
        }
        return new Findings(sources, reason);
    }

    private String reason(JsonNode result) {
        JsonNode content = result.path("content");
        if (!content.isObject()) { content = result.path("result").path("content"); }
        return content.path("reasoning").isTextual() ? content.path("reasoning").asText() : null;
    }

    @Transactional
    public PipelineRunDTO rerun(long songId) {
        String youtubeId = song(songId).youtubeId();
        if (youtubeId == null) {
            throw new ConflictException("The song has no video to check");
        }
        return pipeline.runNow(youtubeId, PendingImportOrigin.ADMIN_RECHECK);
    }

    @Transactional
    public PipelineControlResultDTO update(long songId, UpdateCatalogSongRequest request) {
        if (request == null || (request.releaseYear() == null && request.verificationStatus() == null)) {
            throw new IllegalArgumentException("A release year or verification status is required");
        }
        if (request.releaseYear() != null && (request.releaseYear() < MINIMUM_YEAR || request.releaseYear() > Year.now().getValue())) {
            throw new IllegalArgumentException("Release year must be between " + MINIMUM_YEAR + " and the current year");
        }
        lockSong(song(songId).youtubeId());
        CatalogSongRow existing = lockedSong(songId);
        Integer year = request.releaseYear() == null ? existing.releaseYear() : request.releaseYear();
        String status = request.verificationStatus() == null ? existing.verificationStatus() : request.verificationStatus().name();
        if (VerificationStatus.VERIFIED.name().equals(status) && (year == null || year < MINIMUM_YEAR)) {
            throw new IllegalArgumentException("A verified song needs a release year");
        }
        core.update("UPDATE songs SET release_year = ?, verification_status = ?, proposed_release_year = NULL, proposed_at = NULL WHERE id = ?", year, status, songId);
        engine.signalEmbeddingWork();
        return new PipelineControlResultDTO(1);
    }

    @Transactional
    public PipelineControlResultDTO delete(long songId) {
        String youtubeId = song(songId).youtubeId();
        List<String> videoIds = new ArrayList<>(core.queryForList("SELECT youtube_id FROM alternate_youtube_ids WHERE song_id = ?", String.class, songId));
        if (youtubeId != null) {
            videoIds.add(youtubeId);
        }
        videoIds.stream().sorted().forEach(jobs::lockVideo);
        videoIds.stream().flatMap(video -> core.queryForList(
                        "SELECT id FROM pipeline_runs WHERE youtube_id = ? AND status IN ('ACTIVE', 'FAILED')", Long.class, video).stream())
                .sorted().forEach(engine::discardRun);
        lockSong(youtubeId);
        core.queryForObject("SELECT id FROM songs WHERE id = ? FOR UPDATE", Long.class, songId);
        boolean playing = isSongInActiveGame(songId);
        if (playing) { throw new ConflictException("The song is used by an active game"); }
        try {
            core.update("DELETE FROM song_playlists WHERE song_id = ?", songId);
            core.update("DELETE FROM alternate_youtube_ids WHERE song_id = ?", songId);
            core.update("DELETE FROM song_reports WHERE song_id = ?", songId);
            core.update("DELETE FROM song_confirmations WHERE song_id = ?", songId);
            core.update("DELETE FROM song_artists WHERE song_id = ?", songId);
            core.update("DELETE FROM songs WHERE id = ?", songId);
        } catch (DataIntegrityViolationException referenced) {
            throw new ConflictException("The song is still referenced by another operation");
        }
        return new PipelineControlResultDTO(1);
    }

    // Locks follow delete's order, video locks then song locks then song rows, so a merge never
    // deadlocks against a pipeline save or a delete of the same songs.
    @Transactional
    public PipelineControlResultDTO merge(long keepId, long dropId) {
        if (keepId == dropId) {
            throw new IllegalArgumentException("A song cannot be merged into itself");
        }
        String keepYoutubeId = song(keepId).youtubeId();
        String dropYoutubeId = song(dropId).youtubeId();

        List<String> dropVideoIds = new ArrayList<>(core.queryForList("SELECT youtube_id FROM alternate_youtube_ids WHERE song_id = ?", String.class, dropId));
        if (dropYoutubeId != null) {
            dropVideoIds.add(dropYoutubeId);
        }
        dropVideoIds.stream().sorted().forEach(jobs::lockVideo);
        dropVideoIds.stream().flatMap(video -> core.queryForList(
                        "SELECT id FROM pipeline_runs WHERE youtube_id = ? AND status IN ('ACTIVE', 'FAILED')", Long.class, video).stream())
                .sorted().forEach(engine::discardRun);
        Stream.of(keepYoutubeId, dropYoutubeId).filter(Objects::nonNull).sorted().forEach(this::lockSong);
        core.queryForObject("SELECT id FROM songs WHERE id = ? FOR UPDATE", Long.class, Math.min(keepId, dropId));
        core.queryForObject("SELECT id FROM songs WHERE id = ? FOR UPDATE", Long.class, Math.max(keepId, dropId));

        if (isSongInActiveGame(keepId) || isSongInActiveGame(dropId)) {
            throw new ConflictException("One of the songs is used by an active game");
        }

        core.update("UPDATE alternate_youtube_ids SET song_id = ? WHERE song_id = ?", keepId, dropId);
        if (dropYoutubeId != null && !dropYoutubeId.equals(keepYoutubeId)) {
            core.update("""
                    INSERT INTO alternate_youtube_ids (youtube_id, song_id)
                    VALUES (?, ?)
                    ON CONFLICT (youtube_id) DO UPDATE SET song_id = EXCLUDED.song_id
                    """, dropYoutubeId, keepId);
        }

        core.update("""
                UPDATE song_playlists
                SET song_id = ?
                WHERE song_id = ?
                  AND playlist_id NOT IN (SELECT playlist_id FROM song_playlists WHERE song_id = ?)
                """, keepId, dropId, keepId);
        core.update("DELETE FROM song_playlists WHERE song_id = ?", dropId);

        core.update("""
                UPDATE song_reports
                SET song_id = ?
                WHERE song_id = ?
                  AND reporter_id NOT IN (SELECT reporter_id FROM song_reports WHERE song_id = ?)
                """, keepId, dropId, keepId);
        core.update("DELETE FROM song_reports WHERE song_id = ?", dropId);

        core.update("""
                UPDATE song_confirmations
                SET song_id = ?
                WHERE song_id = ?
                  AND user_id NOT IN (SELECT user_id FROM song_confirmations WHERE song_id = ?)
                """, keepId, dropId, keepId);
        core.update("DELETE FROM song_confirmations WHERE song_id = ?", dropId);

        try {
            core.update("DELETE FROM song_artists WHERE song_id = ?", dropId);
            core.update("DELETE FROM songs WHERE id = ?", dropId);
        } catch (DataIntegrityViolationException referenced) {
            throw new ConflictException("The song is still referenced by another operation");
        }

        return new PipelineControlResultDTO(1);
    }

    private CatalogSongRow song(long songId) {
        return catalogSong(SELECT_CATALOG_SONG, songId);
    }

    private CatalogSongRow lockedSong(long songId) {
        return catalogSong(SELECT_CATALOG_SONG + " FOR UPDATE", songId);
    }

    private CatalogSongRow catalogSong(String query, long songId) {
        return core.query(query, CATALOG_SONG_ROW, songId).stream().findFirst()
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.SONG, songId));
    }

    @Transactional
    public PipelineControlResultDTO dismissProposal(long songId) {
        song(songId);
        core.update("UPDATE songs SET proposed_release_year = NULL, proposed_at = NULL WHERE id = ?", songId);
        return new PipelineControlResultDTO(1);
    }

    @Transactional
    public ProposalBatchResultDTO acceptProposals(ProposalBatchRequest request) {
        return applyToProposals(request, true);
    }

    @Transactional
    public ProposalBatchResultDTO dismissProposals(ProposalBatchRequest request) {
        return applyToProposals(request, false);
    }

    private ProposalBatchResultDTO applyToProposals(ProposalBatchRequest request, boolean accept) {
        if (request == null || request.songIds() == null || request.songIds().isEmpty()) {
            throw new IllegalArgumentException("songIds must not be empty");
        }
        if (request.songIds().size() > MAXIMUM_PROPOSAL_BATCH_SIZE) {
            throw new IllegalArgumentException("At most " + MAXIMUM_PROPOSAL_BATCH_SIZE + " songs per request");
        }
        List<Long> songIds = request.songIds().stream().filter(Objects::nonNull).distinct().sorted().toList();
        List<Long> skipped = new ArrayList<>();
        int affected = 0;
        for (long songId : songIds) {
            if (applyToProposal(songId, accept)) {
                affected++;
            } else {
                skipped.add(songId);
            }
        }
        return new ProposalBatchResultDTO(affected, skipped);
    }

    private boolean applyToProposal(long songId, boolean accept) {
        List<String> youtubeIds = core.queryForList("SELECT youtube_id FROM songs WHERE id = ?", String.class, songId);
        if (youtubeIds.isEmpty()) { return false; }
        if (youtubeIds.getFirst() != null) { lockSong(youtubeIds.getFirst()); }
        List<Integer> proposedYears = core.queryForList(
                "SELECT proposed_release_year FROM songs WHERE id = ? FOR UPDATE", Integer.class, songId);
        if (proposedYears.stream().noneMatch(Objects::nonNull)) { return false; }
        if (!accept) {
            core.update("UPDATE songs SET proposed_release_year = NULL, proposed_at = NULL WHERE id = ?", songId);
            return true;
        }
        if (isSongInActiveGame(songId)) { return false; }
        core.update("UPDATE songs SET release_year = proposed_release_year, proposed_release_year = NULL, proposed_at = NULL WHERE id = ?", songId);
        return true;
    }

    // Each run is queued in its own transaction, so a recheck of the whole catalog never
    // holds one long transaction and every queued run is visible to the stage workers at once.
    public PipelineControlResultDTO recheck(RecheckSongsRequest request) {
        boolean recheckAll = request != null && Boolean.TRUE.equals(request.all());
        List<Long> songIds = request == null || request.songIds() == null ? List.of() : request.songIds();
        List<String> months = request == null || request.months() == null ? List.of() : request.months();
        if (request == null || (!recheckAll && songIds.isEmpty() && months.isEmpty())) {
            throw new IllegalArgumentException("Either all must be true, or songIds or months must not be empty");
        }
        List<Object> parameters = new ArrayList<>();
        StringBuilder songFilter = new StringBuilder();
        if (!recheckAll) {
            List<String> choices = new ArrayList<>();
            if (!months.isEmpty()) {
                choices.add(AdminSongCatalogRepository.RECHECK_MONTH + " IN (" + placeholders(months.size()) + ")");
                parameters.addAll(months);
            }
            if (!songIds.isEmpty()) {
                choices.add("song.id IN (" + placeholders(songIds.size()) + ")");
                parameters.addAll(songIds);
            }
            songFilter.append("AND (").append(String.join(" OR ", choices)).append(")");
        }
        if (request.excludedSongIds() != null && !request.excludedSongIds().isEmpty()) {
            songFilter.append(" AND song.id NOT IN (").append(placeholders(request.excludedSongIds().size())).append(")");
            parameters.addAll(request.excludedSongIds());
        }
        List<String> youtubeIds = core.queryForList("""
                SELECT song.youtube_id FROM songs song
                WHERE %s AND NOT %s
                  %s
                ORDER BY song.id
                """.formatted(AdminSongCatalogRepository.RECHECKABLE_SONG, AdminSongCatalogRepository.SONG_IN_ACTIVE_GAME,
                songFilter), String.class, parameters.toArray());
        youtubeIds.forEach(youtubeId ->
                engine.startRun(youtubeId, PipelineLane.BACKFILL, PendingImportOrigin.ADMIN_RECHECK, null, null));
        return new PipelineControlResultDTO(youtubeIds.size());
    }

    private static String placeholders(int count) {
        return String.join(",", Collections.nCopies(count, "?"));
    }

    public boolean isSongInActiveGame(long songId) {
        return Boolean.TRUE.equals(core.queryForObject("""
                SELECT EXISTS (SELECT FROM rounds WHERE song_id = ?)
                    OR EXISTS (SELECT FROM player_cards WHERE song_id = ?)
                    OR EXISTS (SELECT FROM game_session_song_queue WHERE song_id = ?)
                """, Boolean.class, songId, songId, songId));
    }

    private void lockSong(String youtubeId) {
        if (youtubeId == null) { return; }
        core.queryForObject("SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtext(?))) AS acquired", Integer.class, SONG_LOCK_PREFIX + youtubeId);
    }
}
