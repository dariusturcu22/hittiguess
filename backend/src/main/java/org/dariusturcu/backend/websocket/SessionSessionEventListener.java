package org.dariusturcu.backend.websocket;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.dariusturcu.backend.repository.PlayerRepository;
import org.dariusturcu.backend.security.UserPrincipal;
import org.dariusturcu.backend.service.GameSessionService;
import org.springframework.context.event.EventListener;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.messaging.SessionDisconnectEvent;
import org.springframework.web.socket.messaging.SessionSubscribeEvent;

import java.security.Principal;
import java.util.Optional;

// Tracks session round-topic subscriptions and updates player connection state under the session lock.
@Component
@RequiredArgsConstructor
@Slf4j
public class SessionSessionEventListener {

    private final SessionPresenceRegistry presenceRegistry;
    private final GameSessionService gameSessionService;
    private final PlayerRepository playerRepository;

    @EventListener
    public void handleSubscribe(SessionSubscribeEvent event) {
        StompHeaderAccessor accessor = StompHeaderAccessor.wrap(event.getMessage());
        Optional<Long> userId = extractUserId(event.getUser());
        SessionDestinations.sessionIdFromRoundTopic(accessor.getDestination())
                .filter(sessionId -> userId.isPresent() && playerRepository.existsBySessionIdAndUserId(sessionId, userId.get()))
                .ifPresent(sessionId -> {
                    presenceRegistry.register(accessor.getSessionId(), sessionId, userId.get());
                    reconnectQuietly(sessionId, userId.get());
                });
    }

    @EventListener
    public void handleDisconnect(SessionDisconnectEvent event) {
        presenceRegistry.remove(event.getSessionId())
                .filter(playerSocket -> !presenceRegistry.hasOpenSocket(playerSocket.sessionId(), playerSocket.userId()))
                .ifPresent(playerSocket -> disconnectQuietly(playerSocket.sessionId(), playerSocket.userId()));
    }

    private void reconnectQuietly(Long sessionId, Long userId) {
        try {
            gameSessionService.reconnectPlayer(sessionId, userId, () -> presenceRegistry.hasOpenSocket(sessionId, userId));
        } catch (RuntimeException exception) {
            // Session may have ended before this callback ran.
            log.debug("Reconnect skipped for session {} user {}: {}", sessionId, userId, exception.getMessage());
        }
    }

    private void disconnectQuietly(Long sessionId, Long userId) {
        try {
            gameSessionService.disconnectPlayer(sessionId, userId, () -> presenceRegistry.hasOpenSocket(sessionId, userId));
        } catch (RuntimeException exception) {
            // Player or session may already be gone when disconnect arrives.
            log.debug("Disconnect cleanup skipped for session {} user {}: {}", sessionId, userId, exception.getMessage());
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
