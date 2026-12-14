package org.dariusturcu.backend.difficulty;

import org.springframework.stereotype.Component;

// Scores song difficulty in [0.0, 1.0] from play accuracy and Wikidata sitelinks.
@Component
public class SongDifficultyScorer {

    static final double DIFFICULTY_SCORE_EASIEST = 0.0;
    static final double DIFFICULTY_SCORE_HARDEST = 1.0;

    static final double NEUTRAL_DIFFICULTY_SCORE = 0.5;

    // Minimum scored rounds before play accuracy outweighs the sitelinks proxy.
    static final long PLAY_HISTORY_FULL_TRUST_ROUND_COUNT = 20L;

    // Sitelinks count clamped as the easiest popularity baseline.
    static final int SITELINKS_WIDELY_KNOWN_COUNT = 40;

    static final int SITELINKS_MINIMUM_COUNT = 0;

    public double score(SongDifficultySignals signals) {
        double sitelinksDifficulty = sitelinksDifficulty(signals);

        if (!signals.hasPlacementHistory()) {
            return sitelinksDifficulty;
        }

        double playDifficulty = playDerivedDifficulty(signals.placementStats());
        double playTrustWeight = playTrustWeight(signals.placementStats().scoredRoundCount());
        double blended = playDifficulty * playTrustWeight + sitelinksDifficulty * (1.0 - playTrustWeight);
        return clampToDifficultyRange(blended);
    }

    private double playDerivedDifficulty(SongPlacementStats placementStats) {
        return clampToDifficultyRange(DIFFICULTY_SCORE_HARDEST - placementStats.correctPlacementFraction());
    }

    private double playTrustWeight(long scoredRoundCount) {
        if (scoredRoundCount >= PLAY_HISTORY_FULL_TRUST_ROUND_COUNT) {
            return 1.0;
        }
        return (double) scoredRoundCount / (double) PLAY_HISTORY_FULL_TRUST_ROUND_COUNT;
    }

    private double sitelinksDifficulty(SongDifficultySignals signals) {
        if (signals.wikidataSitelinksCount().isEmpty()) {
            return NEUTRAL_DIFFICULTY_SCORE;
        }

        int sitelinks = clampSitelinks(signals.wikidataSitelinksCount().get());
        double popularityFraction = (double) (sitelinks - SITELINKS_MINIMUM_COUNT)
                / (double) (SITELINKS_WIDELY_KNOWN_COUNT - SITELINKS_MINIMUM_COUNT);
        return clampToDifficultyRange(DIFFICULTY_SCORE_HARDEST - popularityFraction);
    }

    private int clampSitelinks(int sitelinks) {
        if (sitelinks < SITELINKS_MINIMUM_COUNT) {
            return SITELINKS_MINIMUM_COUNT;
        }
        if (sitelinks > SITELINKS_WIDELY_KNOWN_COUNT) {
            return SITELINKS_WIDELY_KNOWN_COUNT;
        }
        return sitelinks;
    }

    private double clampToDifficultyRange(double value) {
        if (value < DIFFICULTY_SCORE_EASIEST) {
            return DIFFICULTY_SCORE_EASIEST;
        }
        if (value > DIFFICULTY_SCORE_HARDEST) {
            return DIFFICULTY_SCORE_HARDEST;
        }
        return value;
    }
}
