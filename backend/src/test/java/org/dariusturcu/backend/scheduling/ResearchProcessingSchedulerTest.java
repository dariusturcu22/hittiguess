package org.dariusturcu.backend.scheduling;

import org.dariusturcu.backend.difficulty.PreparedDifficultyService;
import org.dariusturcu.backend.research.ResearchDeliveryService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;

class ResearchProcessingSchedulerTest {
    private static final Duration ACTIVE_INTERVAL = Duration.ofSeconds(30);
    private static final Duration IDLE_INTERVAL = Duration.ofMinutes(30);

    private ResearchDeliveryService delivery;
    private FakeTaskScheduler taskScheduler;
    private MutableClock clock;
    private ResearchProcessingScheduler scheduler;

    @BeforeEach
    void setUp() {
        delivery = mock(ResearchDeliveryService.class);
        taskScheduler = new FakeTaskScheduler();
        clock = new MutableClock();
        scheduler = new ResearchProcessingScheduler(delivery, mock(PreparedDifficultyService.class),
                taskScheduler.scheduler(), ACTIVE_INTERVAL, IDLE_INTERVAL, clock);
    }

    @Test
    void anEmptyQueueSleepsUntilTheIdleBoundary() {
        when(delivery.deliverBatch()).thenReturn(0);
        scheduler.start();
        taskScheduler.runActivePlan();

        verify(delivery).purgeExpiredQueuedObservations();
        verify(delivery).deliverBatch();
        verifyNoMoreInteractions(delivery);
        assertThat(taskScheduler.activePlan().at()).isEqualTo(Instant.parse("2030-01-01T00:30:00Z"));
        assertThat(taskScheduler.activePlanCount()).isOne();
    }

    @Test
    void aFullBatchRepeatsAfterTheActiveInterval() {
        when(delivery.deliverBatch()).thenReturn(ResearchDeliveryService.DELIVERY_BATCH_SIZE);
        scheduler.start();
        taskScheduler.runActivePlan();

        assertThat(taskScheduler.activePlan().at()).isEqualTo(clock.instant().plus(ACTIVE_INTERVAL));
    }

    @Test
    void aPartialBatchDrainsTheQueueAndSleeps() {
        when(delivery.deliverBatch()).thenReturn(ResearchDeliveryService.DELIVERY_BATCH_SIZE - 1);
        scheduler.start();
        taskScheduler.runActivePlan();

        assertThat(taskScheduler.activePlan().at()).isEqualTo(Instant.parse("2030-01-01T00:30:00Z"));
    }

    @Test
    void aQueuedEventWakesTheIdleDeliveryWithinOneInterval() {
        when(delivery.deliverBatch()).thenReturn(0);
        scheduler.start();
        taskScheduler.runActivePlan();

        scheduler.wakeWithinActiveInterval();
        assertThat(taskScheduler.activePlan().at()).isEqualTo(clock.instant().plus(ACTIVE_INTERVAL));
        taskScheduler.runActivePlan();

        verify(delivery, times(2)).deliverBatch();
    }

    @Test
    void aFailedDeliveryRetriesAfterTheActiveInterval() {
        when(delivery.deliverBatch()).thenThrow(new IllegalStateException("analytics database unavailable"));
        scheduler.start();
        taskScheduler.runActivePlan();

        assertThat(taskScheduler.activePlan().at()).isEqualTo(clock.instant().plus(ACTIVE_INTERVAL));
    }
}
