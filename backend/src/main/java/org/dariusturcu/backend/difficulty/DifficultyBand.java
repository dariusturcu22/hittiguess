package org.dariusturcu.backend.difficulty;

import org.springframework.stereotype.Component;

// Maps a difficulty score in [0, 1] to its tier band.
@Component
public class DifficultyBand {

    static final double EASY_BAND_UPPER_BOUND = 0.34;
    static final double MEDIUM_BAND_UPPER_BOUND = 0.67;

    public DifficultyTier tierForScore(double difficultyScore) {
        if (difficultyScore < EASY_BAND_UPPER_BOUND) {
            return DifficultyTier.EASY;
        }
        if (difficultyScore < MEDIUM_BAND_UPPER_BOUND) {
            return DifficultyTier.MEDIUM;
        }
        return DifficultyTier.HARD;
    }
}
