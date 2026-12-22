package org.dariusturcu.backend.ratelimit;

import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.exception.RateLimitExceededException;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class JoinCodeGuardTest {

    private static final String ADDRESS = "203.0.113.7";
    private static final String OTHER_ADDRESS = "203.0.113.8";
    private static final String JOINED = "joined";

    private final JoinCodeGuard joinCodeGuard = new JoinCodeGuard();

    @Test
    void anAddressIsRefusedAfterTooManyWrongCodesAndOtherAddressesStillJoin() {
        missFrom(ADDRESS, JoinCodeGuard.MAX_MISSES_PER_ADDRESS);

        assertThatThrownBy(() -> joinCodeGuard.guard(ADDRESS, () -> JOINED))
                .isInstanceOf(RateLimitExceededException.class);
        assertThat(joinCodeGuard.guard(OTHER_ADDRESS, () -> JOINED)).isEqualTo(JOINED);
    }

    @Test
    void joinsThatFindTheirGroupCostNothing() {
        for (int attempt = 0; attempt < JoinCodeGuard.MAX_MISSES_PER_ADDRESS * 2; attempt++) {
            assertThat(joinCodeGuard.guard(ADDRESS, () -> JOINED)).isEqualTo(JOINED);
            assertThatThrownBy(() -> joinCodeGuard.guard(ADDRESS, () -> {
                throw new ConflictException("This game is full");
            })).isInstanceOf(ConflictException.class);
        }
    }

    @Test
    void wrongCodesSpreadOverManyAddressesHitTheOverallLimit() {
        for (int caller = 0; caller < JoinCodeGuard.MAX_MISSES_OVERALL; caller++) {
            missFrom("address-" + caller, 1);
        }

        assertThatThrownBy(() -> joinCodeGuard.guard(ADDRESS, () -> JOINED))
                .isInstanceOf(RateLimitExceededException.class);
    }

    private void missFrom(String address, int times) {
        for (int attempt = 0; attempt < times; attempt++) {
            assertThatThrownBy(() -> joinCodeGuard.guard(address, () -> {
                throw new ResourceNotFoundException("Join code not found");
            })).isInstanceOf(ResourceNotFoundException.class);
        }
    }
}
