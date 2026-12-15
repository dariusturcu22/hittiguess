package org.dariusturcu.backend.difficulty;

// Aggregate scored-round placement outcomes for one song.
public record SongPlacementStats(
        Long songId,
        long scoredRoundCount,
        long correctPlacementCount
) {
    public double correctPlacementFraction() {
        if (scoredRoundCount == 0) {
            return 0.0;
        }
        return (double) correctPlacementCount / (double) scoredRoundCount;
    }
}
