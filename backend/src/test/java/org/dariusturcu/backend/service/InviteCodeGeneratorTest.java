package org.dariusturcu.backend.service;

import org.junit.jupiter.api.Test;

import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class InviteCodeGeneratorTest {

    private static final int TAKEN_CANDIDATES = 3;
    private static final int PLAYLIST_ATTEMPTS = 16;

    private final InviteCodeGenerator generator = new InviteCodeGenerator();

    @Test
    void codesKeepTheirAlphabetAndLength() {
        assertThat(generator.playlistInviteCode(candidate -> false)).matches("[A-HJ-NP-Z]{8}");
        assertThat(generator.groupJoinCode(candidate -> false)).matches("[A-Z]{4}");
    }

    @Test
    void aTakenCodeIsDrawnAgain() {
        AtomicInteger attempts = new AtomicInteger();

        generator.playlistInviteCode(candidate -> attempts.incrementAndGet() <= TAKEN_CANDIDATES);

        assertThat(attempts).hasValue(TAKEN_CANDIDATES + 1);
    }

    @Test
    void generationGivesUpWhenEveryCandidateIsTaken() {
        AtomicInteger attempts = new AtomicInteger();

        assertThatThrownBy(() -> generator.playlistInviteCode(candidate -> attempts.incrementAndGet() > 0))
                .isInstanceOf(IllegalStateException.class);
        assertThat(attempts).hasValue(PLAYLIST_ATTEMPTS);
    }
}
