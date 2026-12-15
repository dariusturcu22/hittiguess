package org.dariusturcu.backend.scheduling;

import lombok.extern.slf4j.Slf4j;
import org.dariusturcu.backend.service.GameSessionService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;

/**
 * Runs timed game transitions from the deadlines stored in the database. A pass runs every transition whose
 * deadline has passed and plans the next pass at the earliest deadline still ahead. A transition that fails
 * stays due in the database, so the next pass after the retry interval runs it again until it commits.
 * Commits of round, player and session rows wake the dispatcher in this process. With no running game a pass
 * finds nothing and the job sleeps until the next idle boundary. Startup recovery starts the dispatcher after
 * it stored fresh disconnect marks, so deadlines survive a restart.
 */
@Component
@Slf4j
public class DeadlineDispatcher extends IdleAwareJob {

    private final GameDeadlineReader deadlineReader;
    private final GameSessionService gameSessionService;
    private final Clock clock;

    @Autowired
    public DeadlineDispatcher(GameDeadlineReader deadlineReader, GameSessionService gameSessionService,
            @Qualifier("gameDeadlineTaskScheduler") TaskScheduler taskScheduler,
            @Value("${game.deadlines.retry-interval-millis:2000}") long retryIntervalMillis,
            @Value(IdleSchedule.IDLE_INTERVAL_EXPRESSION) long idleIntervalSeconds) {
        this(deadlineReader, gameSessionService, taskScheduler, Duration.ofMillis(retryIntervalMillis),
                Duration.ofSeconds(idleIntervalSeconds), Clock.systemUTC());
    }

    DeadlineDispatcher(GameDeadlineReader deadlineReader, GameSessionService gameSessionService,
            TaskScheduler taskScheduler, Duration retryInterval, Duration idleInterval, Clock clock) {
        super(taskScheduler, retryInterval, idleInterval, clock);
        this.deadlineReader = deadlineReader;
        this.gameSessionService = gameSessionService;
        this.clock = clock;
    }

    @Override
    public boolean isAutoStartup() {
        return false;
    }

    @Override
    protected boolean runPass() {
        return dispatchDueTransitions(clock.instant());
    }

    /** Runs every transition due at the given time once and returns true when one failed and must be retried. */
    public boolean dispatchDueTransitions(Instant now) {
        List<PendingTransition> pending = deadlineReader.pendingTransitions().stream()
                .sorted(Comparator.comparing(PendingTransition::dueAt))
                .toList();
        boolean anyFailed = false;
        Instant earliestUpcoming = null;
        for (PendingTransition transition : pending) {
            if (!transition.isDue(now)) {
                earliestUpcoming = earliestUpcoming == null ? transition.dueAt() : earliestUpcoming;
                continue;
            }
            anyFailed |= !tryRun(transition);
        }
        if (earliestUpcoming != null) {
            wakeAt(earliestUpcoming);
        }
        return anyFailed;
    }

    private boolean tryRun(PendingTransition transition) {
        try {
            run(transition);
            return true;
        } catch (RuntimeException failure) {
            log.warn("Game transition {} for id {} failed and will retry: {}", transition.kind(),
                    transition.targetId(), failure.getClass().getSimpleName());
            return false;
        }
    }

    private void run(PendingTransition transition) {
        Long targetId = transition.targetId();
        Instant expectedStamp = transition.expectedStamp();
        switch (transition.kind()) {
            case PLACEMENT_TIMEOUT -> gameSessionService.placementTimeoutEffect(targetId);
            case TURN_TIMEOUT -> gameSessionService.turnTimeoutEffect(targetId, expectedStamp);
            case COUNTDOWN_END -> gameSessionService.startBettingWindowEffect(targetId, expectedStamp);
            case BETTING_END -> gameSessionService.revealEffect(targetId, expectedStamp);
            case REVEAL -> gameSessionService.revealEffect(targetId);
            case REVEAL_HOLD_END -> gameSessionService.advanceRoundEffect(targetId, expectedStamp);
            case DJ_DISCONNECT_GRACE -> gameSessionService.djDisconnectTimeoutEffect(targetId, expectedStamp);
            case AUTO_ABANDON -> gameSessionService.checkAutoAbandonEffect(targetId, expectedStamp);
        }
    }
}
