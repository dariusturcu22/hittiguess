package org.dariusturcu.backend.scheduling;

import org.dariusturcu.backend.pipeline.PipelineStage;
import org.dariusturcu.backend.pipeline.StageWakeUps;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.client.ExpectedCount;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.*;
import static org.springframework.test.web.client.response.MockRestResponseCreators.*;

class SongEmbeddingSchedulerTest {
    private static final Duration ACTIVE_INTERVAL = Duration.ofSeconds(10);
    private static final Duration IDLE_INTERVAL = Duration.ofMinutes(30);
    private static final int INDEXED_SONGS = 2;
    private static final String INDEXED_BODY = "{\"indexed\":true,\"retry_scheduled\":false}";
    private static final String NOTHING_INDEXED_BODY = "{\"indexed\":false,\"retry_scheduled\":false}";
    private JdbcTemplate database;
    private MockRestServiceServer server;
    private SongEmbeddingScheduler scheduler;
    private FakeTaskScheduler taskScheduler;
    private MutableClock clock;
    private StageWakeUps stageWakeUps;

    @BeforeEach
    void setUp() {
        database = mock(JdbcTemplate.class);
        RestClient.Builder builder = RestClient.builder();
        server = MockRestServiceServer.bindTo(builder).build();
        taskScheduler = new FakeTaskScheduler();
        clock = new MutableClock();
        stageWakeUps = new StageWakeUps();
        scheduler = new SongEmbeddingScheduler(database, builder.build(), stageWakeUps, taskScheduler.scheduler(),
                ACTIVE_INTERVAL, IDLE_INTERVAL, clock);
    }

    @Test
    void dueWorkCallsInternalIndexer() {
        when(database.queryForObject(SongEmbeddingScheduler.DUE_WORK_QUERY, Boolean.class)).thenReturn(true);
        server.expect(requestTo(SongEmbeddingScheduler.INDEX_NEXT_PATH)).andRespond(withSuccess());
        scheduler.indexNext();
        server.verify();
    }

    @Test
    void indexedSongsAreFollowedByTheNextOneUntilTheQueueRunsDry() {
        when(database.queryForObject(SongEmbeddingScheduler.DUE_WORK_QUERY, Boolean.class)).thenReturn(true);
        server.expect(ExpectedCount.times(INDEXED_SONGS), requestTo(SongEmbeddingScheduler.INDEX_NEXT_PATH))
                .andRespond(withSuccess(INDEXED_BODY, MediaType.APPLICATION_JSON));
        server.expect(requestTo(SongEmbeddingScheduler.INDEX_NEXT_PATH))
                .andRespond(withSuccess(NOTHING_INDEXED_BODY, MediaType.APPLICATION_JSON));
        scheduler.indexNext();
        server.verify();
    }

    @Test
    void oneTickIndexesAtMostTheBurstLimit() {
        when(database.queryForObject(SongEmbeddingScheduler.DUE_WORK_QUERY, Boolean.class)).thenReturn(true);
        server.expect(ExpectedCount.times(SongEmbeddingScheduler.BURST_LIMIT), requestTo(SongEmbeddingScheduler.INDEX_NEXT_PATH))
                .andRespond(withSuccess(INDEXED_BODY, MediaType.APPLICATION_JSON));
        scheduler.indexNext();
        server.verify();
    }

    @Test
    void emptyQueueDoesNotWakeAiService() {
        when(database.queryForObject(SongEmbeddingScheduler.DUE_WORK_QUERY, Boolean.class)).thenReturn(false);
        scheduler.indexNext();
        server.verify();
    }

    @Test
    void unavailableAiServiceLeavesDurableQueueUntouched() {
        when(database.queryForObject(SongEmbeddingScheduler.DUE_WORK_QUERY, Boolean.class)).thenReturn(true);
        server.expect(requestTo(SongEmbeddingScheduler.INDEX_NEXT_PATH)).andRespond(withServerError());
        scheduler.indexNext();
        verify(database).queryForObject(SongEmbeddingScheduler.DUE_WORK_QUERY, Boolean.class);
        verifyNoMoreInteractions(database);
        server.verify();
    }

    @Test
    void anIdleQueueIsNotReadAgainBeforeTheIdleBoundary() {
        when(database.queryForObject(SongEmbeddingScheduler.DUE_WORK_QUERY, Boolean.class)).thenReturn(false);
        scheduler.start();
        taskScheduler.runActivePlan();

        verify(database).queryForObject(SongEmbeddingScheduler.DUE_WORK_QUERY, Boolean.class);
        verify(database).queryForObject(SongEmbeddingScheduler.NEXT_DUE_QUERY, OffsetDateTime.class);
        verifyNoMoreInteractions(database);
        assertThat(taskScheduler.activePlan().at()).isEqualTo(Instant.parse("2030-01-01T00:30:00Z"));
        assertThat(taskScheduler.activePlanCount()).isOne();
    }

    @Test
    void aSongWriteSignalWakesTheIdleJobAndStartsIndexing() {
        when(database.queryForObject(SongEmbeddingScheduler.DUE_WORK_QUERY, Boolean.class)).thenReturn(false, true);
        scheduler.start();
        taskScheduler.runActivePlan();

        scheduler.wake();

        assertThat(taskScheduler.activePlan().at()).isEqualTo(clock.instant());
        server.expect(requestTo(SongEmbeddingScheduler.INDEX_NEXT_PATH))
                .andRespond(withSuccess(NOTHING_INDEXED_BODY, MediaType.APPLICATION_JSON));
        taskScheduler.runActivePlan();
        server.verify();
    }

    @Test
    void theEmbeddingStageWakeUpWakesTheJobAndOtherStagesDoNot() {
        scheduler.start();
        taskScheduler.runActivePlan();
        int plansBefore = taskScheduler.planCount();

        stageWakeUps.wake(PipelineStage.YOUTUBE_METADATA);
        assertThat(taskScheduler.planCount()).isEqualTo(plansBefore);

        stageWakeUps.wake(PipelineStage.EMBEDDING);
        assertThat(taskScheduler.activePlan().at()).isEqualTo(clock.instant());
    }

    @Test
    void aStoppedJobIgnoresStageWakeUps() {
        scheduler.start();
        scheduler.stop();

        stageWakeUps.wake(PipelineStage.EMBEDDING);

        assertThat(taskScheduler.activePlanCount()).isZero();
    }

    @Test
    void aQueuedRowWithALaterRetryTimePlansAPassAtThatTime() {
        OffsetDateTime retryTime = clock.instant().plus(Duration.ofMinutes(5)).atOffset(ZoneOffset.UTC);
        when(database.queryForObject(SongEmbeddingScheduler.DUE_WORK_QUERY, Boolean.class)).thenReturn(false);
        when(database.queryForObject(SongEmbeddingScheduler.NEXT_DUE_QUERY, OffsetDateTime.class)).thenReturn(retryTime);
        scheduler.start();
        taskScheduler.runActivePlan();

        assertThat(taskScheduler.activePlan().at()).isEqualTo(retryTime.toInstant());
    }

    @Test
    void aQueuedRowThatIsAlreadyDueWaitsOneActiveIntervalInsteadOfLooping() {
        when(database.queryForObject(SongEmbeddingScheduler.DUE_WORK_QUERY, Boolean.class)).thenReturn(false);
        when(database.queryForObject(SongEmbeddingScheduler.NEXT_DUE_QUERY, OffsetDateTime.class))
                .thenReturn(clock.instant().minusSeconds(1).atOffset(ZoneOffset.UTC));
        scheduler.start();
        taskScheduler.runActivePlan();

        assertThat(taskScheduler.activePlan().at()).isEqualTo(clock.instant().plus(ACTIVE_INTERVAL));
    }

    @Test
    void aFullBurstRepeatsAfterTheActiveInterval() {
        when(database.queryForObject(SongEmbeddingScheduler.DUE_WORK_QUERY, Boolean.class)).thenReturn(true);
        server.expect(ExpectedCount.times(SongEmbeddingScheduler.BURST_LIMIT), requestTo(SongEmbeddingScheduler.INDEX_NEXT_PATH))
                .andRespond(withSuccess(INDEXED_BODY, MediaType.APPLICATION_JSON));
        scheduler.start();
        taskScheduler.runActivePlan();

        assertThat(taskScheduler.activePlan().at()).isEqualTo(clock.instant().plus(ACTIVE_INTERVAL));
    }
}
