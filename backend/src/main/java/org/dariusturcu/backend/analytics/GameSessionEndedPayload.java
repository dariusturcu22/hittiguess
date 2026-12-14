package org.dariusturcu.backend.analytics;

import java.time.Instant;
import java.util.List;
import java.util.Map;

// Per-game summary stored in analytics after ephemeral session rows are purged.
public record GameSessionEndedPayload(
        long groupId,
        List<Long> playerUserIds,
        Long winningPlayerUserId,
        Map<Long, Integer> cardsWonByPlayerUserId,
        Map<Long, Integer> finalScoreByPlayerUserId,
        Instant endedAt
) {
}
