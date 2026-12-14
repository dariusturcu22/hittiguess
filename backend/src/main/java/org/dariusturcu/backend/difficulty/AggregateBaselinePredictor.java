package org.dariusturcu.backend.difficulty;

import org.springframework.stereotype.Component;

// Baseline predictor that returns the song's aggregate difficulty score unchanged.
@Component
public class AggregateBaselinePredictor implements PersonalizedDifficultyPredictor {

    @Override
    public double predictForPlayer(Long playerId, Long songId, double baselineDifficultyScore) {
        return baselineDifficultyScore;
    }
}
