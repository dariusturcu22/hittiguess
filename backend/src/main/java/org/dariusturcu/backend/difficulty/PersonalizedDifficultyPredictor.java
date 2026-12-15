package org.dariusturcu.backend.difficulty;

// Plug point for per-player difficulty prediction; currently returns the aggregate baseline.
public interface PersonalizedDifficultyPredictor {

    // Predicts song difficulty in [0, 1] for a player, falling back to the baseline.
    double predictForPlayer(Long playerId, Long songId, double baselineDifficultyScore);
}
