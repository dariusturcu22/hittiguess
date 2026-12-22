package org.dariusturcu.backend.model.session;

import org.dariusturcu.backend.difficulty.DifficultyTier;
import org.dariusturcu.backend.model.group.DjMode;
import org.dariusturcu.backend.model.group.PlayMode;

import java.time.Instant;
import java.util.List;

public record GameSessionDTO(
        Long id,
        Long groupId,
        SessionStatus status,
        PlayMode playMode,
        DjMode djMode,
        int winConditionCardCount,
        int currentRoundNumber,
        List<PlayerDTO> players,
        RoundDTO currentRound,
        Instant pausedAt,
        List<Long> audioRequiredPlayerIds,
        List<Long> pausedForPlayerIds,
        DifficultyTier difficultyTier,
        int skipsRemaining) {

    public GameSessionDTO(Long id, Long groupId, SessionStatus status, DjMode djMode, int winConditionCardCount,
            int currentRoundNumber, List<PlayerDTO> players, RoundDTO currentRound, Instant pausedAt,
            List<Long> audioRequiredPlayerIds, List<Long> pausedForPlayerIds, DifficultyTier difficultyTier) {
        this(id, groupId, status, PlayMode.REMOTE, djMode, winConditionCardCount, currentRoundNumber, players,
                currentRound, pausedAt, audioRequiredPlayerIds, pausedForPlayerIds, difficultyTier,
                GameSession.MAX_SKIPS_PER_GAME);
    }
}
