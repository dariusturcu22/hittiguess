package org.dariusturcu.backend.websocket;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.dariusturcu.backend.repository.PlayerRepository;
import org.dariusturcu.backend.security.UserPrincipal;
import org.dariusturcu.backend.service.GameSessionService;
import org.dariusturcu.backend.service.GroupService;
import org.dariusturcu.backend.websocket.PresenceRegistry.Presence;
import org.dariusturcu.backend.websocket.PresenceRegistry.PresenceScope;
import org.springframework.context.event.EventListener;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.messaging.SessionDisconnectEvent;
import org.springframework.web.socket.messaging.SessionSubscribeEvent;

import java.security.Principal;
import java.util.Optional;
import java.util.function.BooleanSupplier;

// Tracks group membership and session round subscriptions. The services check the open sockets
// again under the group or session lock, so a connect that races a disconnect cannot lose.
@Component
@RequiredArgsConstructor
@Slf4j
public class PresenceEventListener {

    private final PresenceRegistry presenceRegistry;
    private final GroupService groupService;
    private final GameSessionService gameSessionService;
    private final PlayerRepository playerRepository;

    @EventListener
    public void handleSubscribe(SessionSubscribeEvent event) {
        StompHeaderAccessor accessor = StompHeaderAccessor.wrap(event.getMessage());
        Optional<Long> userId = extractUserId(event.getUser());
        if (userId.isEmpty()) {
            return;
        }
        GroupDestinations.groupIdFromMembershipTopic(accessor.getDestination())
                .ifPresent(groupId -> markPresent(accessor.getSessionId(),
                        new Presence(PresenceScope.GROUP, groupId, userId.get())));
        SessionDestinations.sessionIdFromRoundTopic(accessor.getDestination())
                .filter(sessionId -> playerRepository.existsBySessionIdAndUserId(sessionId, userId.get()))
                .ifPresent(sessionId -> markPresent(accessor.getSessionId(),
                        new Presence(PresenceScope.GAME_SESSION, sessionId, userId.get())));
    }

    @EventListener
    public void handleDisconnect(SessionDisconnectEvent event) {
        presenceRegistry.remove(event.getSessionId()).stream()
                .filter(presence -> !presenceRegistry.hasOpenSocket(presence))
                .forEach(this::markAway);
    }

    private void markPresent(String stompSessionId, Presence presence) {
        if (!presenceRegistry.register(stompSessionId, presence)) {
            return;
        }
        BooleanSupplier hasOpenSocket = () -> presenceRegistry.hasOpenSocket(presence);
        try {
            switch (presence.scope()) {
                case GROUP -> groupService.reconnectMember(presence.scopeId(), presence.userId(), hasOpenSocket);
                case GAME_SESSION -> gameSessionService.reconnectPlayer(presence.scopeId(), presence.userId(), hasOpenSocket);
            }
        } catch (RuntimeException exception) {
            // The member may have left, or the session ended, before the subscribe event ran.
            log.debug("Reconnect skipped for {}: {}", presence, exception.getMessage());
        }
    }

    private void markAway(Presence presence) {
        BooleanSupplier hasOpenSocket = () -> presenceRegistry.hasOpenSocket(presence);
        try {
            switch (presence.scope()) {
                case GROUP -> groupService.disconnectMember(presence.scopeId(), presence.userId(), hasOpenSocket);
                case GAME_SESSION -> gameSessionService.disconnectPlayer(presence.scopeId(), presence.userId(), hasOpenSocket);
            }
        } catch (RuntimeException exception) {
            // The member, player, group or session may already be gone when the socket closes.
            log.debug("Disconnect cleanup skipped for {}: {}", presence, exception.getMessage());
        }
    }

    private Optional<Long> extractUserId(Principal principal) {
        if (principal instanceof Authentication authentication
                && authentication.getPrincipal() instanceof UserPrincipal userPrincipal) {
            return Optional.of(userPrincipal.getUser().getId());
        }
        return Optional.empty();
    }
}
