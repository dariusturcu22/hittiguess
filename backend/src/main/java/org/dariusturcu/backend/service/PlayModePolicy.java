package org.dariusturcu.backend.service;

import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.Player;

// Decides whether a session's play mode depends on audio shares and pauses playback when one fails.
// Remote play uses the full audio rules. Room play will skip audio checks and pauses.
public interface PlayModePolicy {

    boolean requiresAudioShare(GameSession session, Player player);

    boolean pausesForAudio(GameSession session);
}
