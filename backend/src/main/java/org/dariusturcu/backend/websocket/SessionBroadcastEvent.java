package org.dariusturcu.backend.websocket;

// Session state broadcast payload (RoundDTO, or SessionResultsDTO / null on SESSION_ENDED).
public record SessionBroadcastEvent(SessionEventType type, Long sessionId, Object payload) {
}
