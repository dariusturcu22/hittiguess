package org.dariusturcu.backend.model.session;

// avatarUrl and turnOrder are null for results stored without them.
public record PlayerResultDTO(Long playerId, String displayName, int cardCount, int rank, String avatarUrl,
                              Integer turnOrder) {
}
