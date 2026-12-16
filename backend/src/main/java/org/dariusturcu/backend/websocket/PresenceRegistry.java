package org.dariusturcu.backend.websocket;

import org.springframework.stereotype.Component;

import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.ConcurrentHashMap;

// Counts open STOMP sessions per user in each group and game session; a user is away only after
// the last socket closes. One STOMP session holds at most one presence per scope.
@Component
public class PresenceRegistry {

    public enum PresenceScope {
        GROUP,
        GAME_SESSION
    }

    public record Presence(PresenceScope scope, Long scopeId, Long userId) {
    }

    private record SocketScope(String stompSessionId, PresenceScope scope) {
    }

    private final Map<SocketScope, Presence> presenceBySocketScope = new ConcurrentHashMap<>();

    public void register(String stompSessionId, Presence presence) {
        presenceBySocketScope.put(new SocketScope(stompSessionId, presence.scope()), presence);
    }

    public List<Presence> remove(String stompSessionId) {
        return Arrays.stream(PresenceScope.values())
                .map(scope -> presenceBySocketScope.remove(new SocketScope(stompSessionId, scope)))
                .filter(Objects::nonNull)
                .toList();
    }

    public boolean hasOpenSocket(Presence presence) {
        return presenceBySocketScope.containsValue(presence);
    }
}
