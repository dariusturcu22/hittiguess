package org.dariusturcu.backend.service;

import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.Round;

import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

public final class CompetitorRules {

    private CompetitorRules() {
    }

    // A fixed DJ does not play, so results and statistics leave them out. A player who took the
    // role over after having turns of their own still competed.
    public static List<Player> competitors(GameSession session, List<Round> rounds) {
        Set<Long> playerIdsWithTurns = rounds.stream()
                .map(round -> round.getActivePlayer().getId())
                .collect(Collectors.toSet());
        return session.getPlayers().stream()
                .filter(player -> !player.isHeldFixedDj() || playerIdsWithTurns.contains(player.getId()))
                .toList();
    }
}
