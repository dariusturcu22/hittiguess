package org.dariusturcu.backend.service;

import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.Round;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class CompetitorRulesTest {

    @Test
    void leavesOutAFixedDjWithoutATurnAndKeepsOneWhoPlayedBeforeTakingTheRole() {
        Player originalDj = player(1L, true);
        Player playerWhoTookOver = player(2L, true);
        Player regularPlayer = player(3L, false);
        GameSession session = new GameSession();
        List.of(originalDj, playerWhoTookOver, regularPlayer).forEach(session::addPlayer);
        Round turn = new Round();
        turn.setActivePlayer(playerWhoTookOver);

        assertThat(CompetitorRules.competitors(session, List.of(turn)))
                .containsExactly(playerWhoTookOver, regularPlayer);
    }

    private Player player(Long id, boolean heldFixedDj) {
        Player player = new Player();
        player.setId(id);
        player.setHeldFixedDj(heldFixedDj);
        return player;
    }
}
