package org.dariusturcu.backend.service;

import java.time.Instant;
import java.time.temporal.ChronoUnit;

// Postgres stores timestamps to microseconds, so scheduled instants truncate to match.
final class GameSessionTime {

    private GameSessionTime() {
    }

    static Instant now() {
        return Instant.now().truncatedTo(ChronoUnit.MICROS);
    }
}
