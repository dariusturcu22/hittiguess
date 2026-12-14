package org.dariusturcu.backend.difficulty;

import java.util.Optional;

// Per-song inputs for difficulty scoring; absent sitelinks default to neutral.
public record SongDifficultySignals(
        Long songId,
        SongPlacementStats placementStats,
        Optional<Integer> wikidataSitelinksCount
) {
    public boolean hasPlacementHistory() {
        return placementStats != null && placementStats.scoredRoundCount() > 0;
    }
}
