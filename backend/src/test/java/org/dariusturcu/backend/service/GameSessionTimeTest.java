package org.dariusturcu.backend.service;

import org.junit.jupiter.api.Test;

import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;

class GameSessionTimeTest {

    private static final int NANOS_PER_MICROSECOND = 1_000;

    @Test
    void nowTruncatesToMicrosecondPrecision() {
        Instant before = Instant.now();
        Instant now = GameSessionTime.now();
        Instant after = Instant.now();

        assertThat(now.getNano() % NANOS_PER_MICROSECOND).isZero();
        assertThat(now).isBetween(before.minusNanos(NANOS_PER_MICROSECOND), after.plusNanos(NANOS_PER_MICROSECOND));
    }
}
