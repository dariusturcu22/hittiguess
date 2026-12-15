package org.dariusturcu.backend.websocket;

import org.dariusturcu.backend.model.session.GameSessionDTO;

// Session state broadcast. The payload is the changed part (RoundDTO, or SessionResultsDTO / null on
// SESSION_ENDED). The session is the full session snapshot that clients write into their cache. It is
// null for events that do not change session state (placement previews, correct guesses, session end).
public record SessionBroadcastEvent(SessionEventType type, Long sessionId, Object payload, GameSessionDTO session) {

    public SessionBroadcastEvent(SessionEventType type, Long sessionId, Object payload) {
        this(type, sessionId, payload, null);
    }
}
