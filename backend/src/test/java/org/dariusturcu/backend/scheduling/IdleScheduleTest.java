package org.dariusturcu.backend.scheduling;

import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;

class IdleScheduleTest {
    private static final Duration INTERVAL = Duration.ofMinutes(30);

    @Test
    void theBoundaryAfterAnInstantIsTheNextMultipleOfTheInterval() {
        assertThat(IdleSchedule.nextBoundary(Instant.parse("2030-01-01T00:07:30Z"), INTERVAL))
                .isEqualTo(Instant.parse("2030-01-01T00:30:00Z"));
    }

    @Test
    void anInstantOnABoundaryMovesToTheFollowingBoundary() {
        assertThat(IdleSchedule.nextBoundary(Instant.parse("2030-01-01T00:30:00Z"), INTERVAL))
                .isEqualTo(Instant.parse("2030-01-01T01:00:00Z"));
    }

    @Test
    void everyJobComputesTheSameBoundaryForTheSameMoment() {
        Instant moment = Instant.parse("2030-03-05T17:41:12Z");

        assertThat(IdleSchedule.nextBoundary(moment, INTERVAL)).isEqualTo(IdleSchedule.nextBoundary(moment.plusSeconds(1), INTERVAL));
    }
}
