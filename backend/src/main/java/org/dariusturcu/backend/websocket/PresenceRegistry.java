package org.dariusturcu.backend.websocket;

import org.springframework.stereotype.Component;

import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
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

    // Far more than the sockets that can close while one subscribe event is still being handled.
    private static final int REMEMBERED_CLOSED_SOCKETS = 1_000;

    private final Map<SocketScope, Presence> presenceBySocketScope = new ConcurrentHashMap<>();
    private final Set<String> recentlyClosedSockets = Collections.newSetFromMap(new LinkedHashMap<>() {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, Boolean> eldest) {
            return size() > REMEMBERED_CLOSED_SOCKETS;
        }
    });

    /** Returns false for a socket that has already closed, because nothing would ever remove its presence. */
    public synchronized boolean register(String stompSessionId, Presence presence) {
        if (recentlyClosedSockets.contains(stompSessionId)) {
            return false;
        }
        presenceBySocketScope.put(new SocketScope(stompSessionId, presence.scope()), presence);
        return true;
    }

    public synchronized List<Presence> remove(String stompSessionId) {
        recentlyClosedSockets.add(stompSessionId);
        return Arrays.stream(PresenceScope.values())
                .map(scope -> presenceBySocketScope.remove(new SocketScope(stompSessionId, scope)))
                .filter(Objects::nonNull)
                .toList();
    }

    public boolean hasOpenSocket(Presence presence) {
        return presenceBySocketScope.containsValue(presence);
    }
}
