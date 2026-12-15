package org.dariusturcu.backend.scheduling;

import lombok.extern.slf4j.Slf4j;
import org.dariusturcu.backend.difficulty.PreparedDifficultyService;
import org.dariusturcu.backend.research.ResearchDeliveryService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.util.concurrent.TimeUnit;

/**
 * Delivers queued research events to the analytics database. Queueing an event wakes the delivery; an
 * empty queue leaves it asleep until the next event or the idle boundary. The difficulty refresh keeps its
 * own long interval.
 */
@Component
@Slf4j
public class ResearchProcessingScheduler extends IdleAwareJob {
    private final ResearchDeliveryService delivery;
    private final PreparedDifficultyService difficulty;

    @Autowired
    public ResearchProcessingScheduler(ResearchDeliveryService delivery, PreparedDifficultyService difficulty,
            @Qualifier("taskScheduler") TaskScheduler taskScheduler,
            @Value("${research.delivery.interval-seconds:30}") long activeIntervalSeconds,
            @Value(IdleSchedule.IDLE_INTERVAL_EXPRESSION) long idleIntervalSeconds) {
        this(delivery, difficulty, taskScheduler, Duration.ofSeconds(activeIntervalSeconds),
                Duration.ofSeconds(idleIntervalSeconds), Clock.systemUTC());
    }

    ResearchProcessingScheduler(ResearchDeliveryService delivery, PreparedDifficultyService difficulty,
            TaskScheduler taskScheduler, Duration activeInterval, Duration idleInterval, Clock clock) {
        super(taskScheduler, activeInterval, idleInterval, clock);
        this.delivery = delivery;
        this.difficulty = difficulty;
    }

    @Override
    protected boolean runPass() {
        return deliver();
    }

    boolean deliver() {
        try {
            delivery.purgeExpiredQueuedObservations();
            return delivery.deliverBatch() >= ResearchDeliveryService.DELIVERY_BATCH_SIZE;
        } catch (RuntimeException failure) {
            log.warn("Research delivery postponed: {}", failure.getClass().getSimpleName());
            return true;
        }
    }

    @Scheduled(fixedDelayString = "${difficulty.refresh.interval-hours:6}", timeUnit = TimeUnit.HOURS)
    public void refresh() {
        try {
            difficulty.refresh();
        } catch (RuntimeException failure) {
            log.warn("Difficulty refresh postponed; previous scores remain available: {}", failure.getClass().getSimpleName());
        }
    }
}
