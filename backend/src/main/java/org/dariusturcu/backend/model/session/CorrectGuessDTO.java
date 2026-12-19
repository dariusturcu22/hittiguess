package org.dariusturcu.backend.model.session;

// Broadcast to the whole session for every correct artist or title guess. Says who and
// which part, never the answer itself. The totals and the token count are the player's
// values after the guess, so a client can update its cached session without a request.
public record CorrectGuessDTO(Long roundId, Long playerId, String displayName, boolean artistGuessed, boolean titleGuessed,
                              int totalArtistsGuessed, int totalTitlesGuessed, int tokenCount) {
}
