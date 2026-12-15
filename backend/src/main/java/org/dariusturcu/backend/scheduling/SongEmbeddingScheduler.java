package org.dariusturcu.backend.scheduling;

import lombok.extern.slf4j.Slf4j;
import org.dariusturcu.backend.pipeline.PipelineStage;
import org.dariusturcu.backend.pipeline.StageWakeUps;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;

/**
 * Indexes queued song embeddings. Database triggers fill the queue, so song writes in this process
 * and the embedding stage resume wake the job. Without a signal the job checks the queue at the idle
 * boundary and at the next retry time of a queued row.
 */
@Component
@Slf4j
public class SongEmbeddingScheduler extends IdleAwareJob implements StageWakeUps.Listener {
    static final String INDEX_NEXT_PATH = "/catalog/index-next";
    static final int BURST_LIMIT = 20;
    static final String DUE_WORK_QUERY = """
            SELECT EXISTS (SELECT FROM song_embedding_queue WHERE available_at <= now()
                AND NOT EXISTS (SELECT FROM stage_controls WHERE stage = 'EMBEDDING' AND paused))
            """;
    static final String NEXT_DUE_QUERY = """
            SELECT min(available_at) FROM song_embedding_queue
            WHERE NOT EXISTS (SELECT FROM stage_controls WHERE stage = 'EMBEDDING' AND paused)
            """;
    private final JdbcTemplate jdbcTemplate;
    private final RestClient aiServiceRestClient;
    private final StageWakeUps stageWakeUps;

    @Autowired
    public SongEmbeddingScheduler(@Qualifier("coreJdbcTemplate") JdbcTemplate jdbcTemplate,
            @Qualifier("catalogIndexingRestClient") RestClient aiServiceRestClient, StageWakeUps stageWakeUps,
            @Qualifier("catalogEmbeddingTaskScheduler") TaskScheduler taskScheduler,
            @Value("${catalog.embedding.interval-seconds:10}") long activeIntervalSeconds,
            @Value(IdleSchedule.IDLE_INTERVAL_EXPRESSION) long idleIntervalSeconds) {
        this(jdbcTemplate, aiServiceRestClient, stageWakeUps, taskScheduler, Duration.ofSeconds(activeIntervalSeconds),
                Duration.ofSeconds(idleIntervalSeconds), Clock.systemUTC());
    }

    SongEmbeddingScheduler(JdbcTemplate jdbcTemplate, RestClient aiServiceRestClient, StageWakeUps stageWakeUps,
            TaskScheduler taskScheduler, Duration activeInterval, Duration idleInterval, Clock clock) {
        super(taskScheduler, activeInterval, idleInterval, clock);
        this.jdbcTemplate = jdbcTemplate;
        this.aiServiceRestClient = aiServiceRestClient;
        this.stageWakeUps = stageWakeUps;
    }

    @Override
    public synchronized void start() {
        stageWakeUps.register(this);
        super.start();
    }

    @Override
    public synchronized void stop() {
        stageWakeUps.unregister(this);
        super.stop();
    }

    @Override
    public void wake(PipelineStage stage) {
        if (stage == PipelineStage.EMBEDDING) {
            wake();
        }
    }

    @Override
    public void wakeAt(PipelineStage stage, Instant dueAt) {
        if (stage == PipelineStage.EMBEDDING) {
            wakeAt(dueAt);
        }
    }

    @Override
    protected boolean runPass() {
        return indexNext();
    }

    public boolean indexNext() {
        try {
            if (!Boolean.TRUE.equals(jdbcTemplate.queryForObject(DUE_WORK_QUERY, Boolean.class))) {
                planNextQueuedRow();
                return false;
            }
            // Keeps indexing while songs are being stored, so a playlist does not wait one interval per song.
            for (int indexed = 0; indexed < BURST_LIMIT; indexed++) {
                IndexingOutcome outcome = aiServiceRestClient.post().uri(INDEX_NEXT_PATH).retrieve().body(IndexingOutcome.class);
                if (outcome == null || !outcome.indexed()) {
                    planNextQueuedRow();
                    return false;
                }
            }
            return true;
        } catch (RuntimeException failure) {
            log.warn("Catalog embedding indexing postponed: {}", failure.getClass().getSimpleName());
            return true;
        }
    }

    private void planNextQueuedRow() {
        OffsetDateTime nextAvailableAt = jdbcTemplate.queryForObject(NEXT_DUE_QUERY, OffsetDateTime.class);
        if (nextAvailableAt != null) {
            wakeAtOrAfterActiveInterval(nextAvailableAt.toInstant());
        }
    }

    record IndexingOutcome(boolean indexed) {
    }
}
