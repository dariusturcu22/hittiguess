package org.dariusturcu.backend.websocket;

import org.springframework.stereotype.Component;

import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

// Tracks open STOMP sessions per player; disconnect triggers once the last socket closes.
@Component
public class SessionPresenceRegistry {

    public record PlayerSocket(Long sessionId, Long userId) {
    }

    private final Map<String, PlayerSocket> playerSocketByStompSessionId = new ConcurrentHashMap<>();

    public void register(String stompSessionId, Long sessionId, Long userId) {
        playerSocketByStompSessionId.put(stompSessionId, new PlayerSocket(sessionId, userId));
    }

    public Optional<PlayerSocket> remove(String stompSessionId) {
        return Optional.ofNullable(playerSocketByStompSessionId.remove(stompSessionId));
    }

    public boolean hasOpenSocket(Long sessionId, Long userId) {
        return playerSocketByStompSessionId.containsValue(new PlayerSocket(sessionId, userId));
    }
}
