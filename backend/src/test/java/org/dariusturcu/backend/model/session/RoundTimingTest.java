package org.dariusturcu.backend.model.session;

import org.junit.jupiter.api.Test;

import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;

class RoundTimingTest {

    @Test
    void theBettingWindowLastsThirtySeconds() {
        assertThat(RoundTiming.BETTING_WINDOW).isEqualTo(Duration.ofSeconds(30));
    }
}
