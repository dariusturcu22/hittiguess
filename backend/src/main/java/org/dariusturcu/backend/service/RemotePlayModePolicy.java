package org.dariusturcu.backend.service;

import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.Player;
import org.springframework.stereotype.Component;

// Remote play keeps every required sharer's audio alive before and during the game.
@Component
public class RemotePlayModePolicy implements PlayModePolicy {

    @Override
    public boolean requiresAudioShare(GameSession session, Player player) {
        return SessionAudioRules.requiredSharers(session).stream()
                .anyMatch(sharer -> sharer.getId().equals(player.getId()));
    }

    @Override
    public boolean pausesForAudio(GameSession session) {
        return !SessionAudioRules.blockingSharers(session).isEmpty();
    }
}
