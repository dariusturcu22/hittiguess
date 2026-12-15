package org.dariusturcu.backend.scheduling;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.SmartLifecycle;
import org.springframework.scheduling.TaskScheduler;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.ScheduledFuture;

/**
 * A database job that runs only when a signal asks for it. A pass that reports remaining work
 * repeats after the active interval. A pass that finds nothing leaves the job asleep until the
 * next signal or the next idle boundary, which recovers work that no in-process signal announced.
 */
public abstract class IdleAwareJob implements SmartLifecycle {
    private static final Logger LOGGER = LoggerFactory.getLogger(IdleAwareJob.class);

    private final TaskScheduler taskScheduler;
    private final Duration activeInterval;
    private final Duration idleInterval;
    private final Clock clock;
    private boolean started;
    private boolean passRunning;
    private Instant plannedAt;
    private ScheduledFuture<?> plannedTask;
    private Instant requestedDuringPass;

    protected IdleAwareJob(TaskScheduler taskScheduler, Duration activeInterval, Duration idleInterval, Clock clock) {
        IdleSchedule.requirePositiveInterval(activeInterval, "The active interval");
        IdleSchedule.requirePositiveInterval(idleInterval, "The idle interval");
        if (idleInterval.compareTo(activeInterval) < 0) {
            throw new IllegalArgumentException("The idle interval cannot be shorter than the active interval");
        }
        this.taskScheduler = taskScheduler;
        this.activeInterval = activeInterval;
        this.idleInterval = idleInterval;
        this.clock = clock;
    }

    /** Returns true when more work is expected soon, so the next pass follows after the active interval. */
    protected abstract boolean runPass();

    public void wake() {
        wakeAt(clock.instant());
    }

    public void wakeWithinActiveInterval() {
        wakeAt(clock.instant().plus(activeInterval));
    }

    protected void wakeAtOrAfterActiveInterval(Instant dueAt) {
        Instant earliestRepeat = clock.instant().plus(activeInterval);
        wakeAt(dueAt.isBefore(earliestRepeat) ? earliestRepeat : dueAt);
    }

    public synchronized void wakeAt(Instant dueAt) {
        if (!started) {
            return;
        }
        if (passRunning) {
            requestedDuringPass = earliest(requestedDuringPass, dueAt);
            return;
        }
        plan(dueAt);
    }

    @Override
    public synchronized void start() {
        if (started) {
            return;
        }
        started = true;
        plan(clock.instant());
    }

    @Override
    public synchronized void stop() {
        started = false;
        cancelPlannedTask();
    }

    @Override
    public synchronized boolean isRunning() {
        return started;
    }

    private void pass() {
        synchronized (this) {
            if (!started || passRunning) {
                return;
            }
            passRunning = true;
            plannedAt = null;
            plannedTask = null;
        }
        boolean workRemains = true;
        try {
            workRemains = runPass();
        } catch (RuntimeException failure) {
            LOGGER.warn("{} pass failed: {}", getClass().getSimpleName(), failure.getClass().getSimpleName());
        } finally {
            finishPass(workRemains);
        }
    }

    private synchronized void finishPass(boolean workRemains) {
        passRunning = false;
        Instant requested = requestedDuringPass;
        requestedDuringPass = null;
        if (!started) {
            return;
        }
        Instant now = clock.instant();
        Instant nextPassAt = workRemains ? now.plus(activeInterval) : IdleSchedule.nextBoundary(now, idleInterval);
        plan(earliest(requested, nextPassAt));
    }

    private void plan(Instant dueAt) {
        if (plannedAt != null && !dueAt.isBefore(plannedAt)) {
            return;
        }
        cancelPlannedTask();
        plannedAt = dueAt;
        plannedTask = taskScheduler.schedule(this::pass, dueAt);
    }

    private void cancelPlannedTask() {
        if (plannedTask != null) {
            plannedTask.cancel(false);
        }
        plannedTask = null;
        plannedAt = null;
    }

    private static Instant earliest(Instant first, Instant second) {
        if (first == null) {
            return second;
        }
        return first.isBefore(second) ? first : second;
    }
}
