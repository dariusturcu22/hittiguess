package org.dariusturcu.backend.websocket;

import org.springframework.stereotype.Component;

import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

// Counts open STOMP sessions per member and group; a member is away only after the last socket closes.
@Component
public class GroupPresenceRegistry {

    public record GroupSocket(Long groupId, Long userId) {
    }

    private final Map<String, GroupSocket> groupSocketByStompSessionId = new ConcurrentHashMap<>();

    public void register(String stompSessionId, Long groupId, Long userId) {
        groupSocketByStompSessionId.put(stompSessionId, new GroupSocket(groupId, userId));
    }

    public Optional<GroupSocket> remove(String stompSessionId) {
        return Optional.ofNullable(groupSocketByStompSessionId.remove(stompSessionId));
    }

    public boolean hasOpenSocket(Long groupId, Long userId) {
        return groupSocketByStompSessionId.containsValue(new GroupSocket(groupId, userId));
    }
}
