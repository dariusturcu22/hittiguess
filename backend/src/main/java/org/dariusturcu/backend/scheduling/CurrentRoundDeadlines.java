package org.dariusturcu.backend.scheduling;

import org.dariusturcu.backend.model.session.PlayerStatus;
import org.dariusturcu.backend.model.session.RoundStatus;

import java.time.Instant;

/** The stored deadline fields of the current round in a running, unpaused session, with its active player's disconnect mark. */
public record CurrentRoundDeadlines(
        Long roundId,
        RoundStatus status,
        Instant placementEndsAt,
        Instant lockedInAt,
        Instant bettingWindowEndsAt,
        Instant scoredAt,
        Long activePlayerId,
        PlayerStatus activePlayerStatus,
        Instant activePlayerDisconnectedAt) {
}
