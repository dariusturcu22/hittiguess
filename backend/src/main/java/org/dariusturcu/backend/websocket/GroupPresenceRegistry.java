package org.dariusturcu.backend.websocket;

import org.springframework.stereotype.Component;

import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

// Per-instance map from STOMP session ID to group ID for disconnect tracking.
@Component
public class GroupPresenceRegistry {

    private final Map<String, Long> groupIdBySessionId = new ConcurrentHashMap<>();

    public void register(String sessionId, Long groupId) {
        groupIdBySessionId.put(sessionId, groupId);
    }

    public Optional<Long> groupIdFor(String sessionId) {
        return Optional.ofNullable(groupIdBySessionId.get(sessionId));
    }

    public void remove(String sessionId) {
        groupIdBySessionId.remove(sessionId);
    }
}
