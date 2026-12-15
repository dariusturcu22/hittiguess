package org.dariusturcu.backend.scheduling;

import java.time.Duration;
import java.time.Instant;

/**
 * Idle database checks land on shared clock boundaries, so every idle job and probe wakes a
 * suspended database in the same moment instead of one after another.
 */
public final class IdleSchedule {
    private static final long DEFAULT_IDLE_INTERVAL_MINUTES = 30;
    private static final long SECONDS_PER_MINUTE = 60;
    public static final long DEFAULT_IDLE_INTERVAL_SECONDS = DEFAULT_IDLE_INTERVAL_MINUTES * SECONDS_PER_MINUTE;
    public static final String IDLE_INTERVAL_EXPRESSION =
            "${scheduling.idle-interval-seconds:" + DEFAULT_IDLE_INTERVAL_SECONDS + "}";

    private IdleSchedule() {
    }

    public static Duration requirePositiveInterval(Duration interval, String description) {
        if (interval == null || interval.toMillis() <= 0) {
            throw new IllegalArgumentException(description + " must be positive");
        }
        return interval;
    }

    public static Instant nextBoundary(Instant after, Duration interval) {
        long intervalMillis = requirePositiveInterval(interval, "The schedule interval").toMillis();
        long boundaryMillis = (Math.floorDiv(after.toEpochMilli(), intervalMillis) + 1) * intervalMillis;
        return Instant.ofEpochMilli(boundaryMillis);
    }
}
