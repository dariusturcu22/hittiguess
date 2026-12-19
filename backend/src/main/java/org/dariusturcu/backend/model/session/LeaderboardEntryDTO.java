package org.dariusturcu.backend.model.session;

// rank is a competition rank: players with the same value share it, and the next
// distinct value skips the places they took.
// avatarUrl and turnOrder are null for results stored without them.
public record LeaderboardEntryDTO(Long playerId, String displayName, int value, int rank, String avatarUrl,
                                  Integer turnOrder) {
}
