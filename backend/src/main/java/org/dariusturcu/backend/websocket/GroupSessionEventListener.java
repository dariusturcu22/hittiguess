package org.dariusturcu.backend.websocket;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.dariusturcu.backend.security.UserPrincipal;
import org.dariusturcu.backend.service.GroupService;
import org.springframework.context.event.EventListener;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.messaging.SessionDisconnectEvent;
import org.springframework.web.socket.messaging.SessionSubscribeEvent;

import java.security.Principal;
import java.util.Optional;

// Tracks group socket subscriptions and updates member connection status on disconnect.
@Component
@RequiredArgsConstructor
@Slf4j
public class GroupSessionEventListener {

    private final GroupPresenceRegistry presenceRegistry;
    private final GroupService groupService;

    @EventListener
    public void handleSubscribe(SessionSubscribeEvent event) {
        StompHeaderAccessor accessor = StompHeaderAccessor.wrap(event.getMessage());
        GroupDestinations.groupIdFromMembershipTopic(accessor.getDestination())
                .ifPresent(groupId -> {
                    presenceRegistry.register(accessor.getSessionId(), groupId);
                    extractUserId(event.getUser()).ifPresent(userId -> reconnectQuietly(groupId, userId));
                });
    }

    @EventListener
    public void handleDisconnect(SessionDisconnectEvent event) {
        String sessionId = event.getSessionId();
        presenceRegistry.groupIdFor(sessionId).ifPresent(groupId ->
                extractUserId(event.getUser()).ifPresent(userId -> disconnectQuietly(groupId, userId)));
        presenceRegistry.remove(sessionId);
    }

    private void disconnectQuietly(Long groupId, Long userId) {
        try {
            groupService.disconnectMember(groupId, userId);
        } catch (RuntimeException exception) {
            // Member may have already left or the group may be deleted.
            log.debug("Disconnect cleanup skipped for group {} user {}: {}", groupId, userId, exception.getMessage());
        }
    }

    private void reconnectQuietly(Long groupId, Long userId) {
        try {
            groupService.reconnectMember(groupId, userId);
        } catch (RuntimeException exception) {
            // Member may have left before the subscribe event was processed.
            log.debug("Reconnect skipped for group {} user {}: {}", groupId, userId, exception.getMessage());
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
