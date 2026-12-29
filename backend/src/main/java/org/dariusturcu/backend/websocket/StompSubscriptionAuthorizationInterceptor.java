package org.dariusturcu.backend.websocket;

import lombok.NonNull;
import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.ratelimit.RateLimiterRegistry;
import org.dariusturcu.backend.repository.MemberRepository;
import org.dariusturcu.backend.repository.PlayerRepository;
import org.dariusturcu.backend.security.UserPrincipal;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.MessagingException;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Component;

import java.security.Principal;
import java.time.Duration;
import java.util.Optional;

// Authorizes STOMP SUBSCRIBE frames by group or session membership and allows /user queues and
// the connection check.
// Rejects client SEND and MESSAGE frames targeting broker prefixes directly.
@Component
@RequiredArgsConstructor
public class StompSubscriptionAuthorizationInterceptor implements ChannelInterceptor {

    private static final String USER_DESTINATION_PREFIX = "/user/";
    private static final String APPLICATION_DESTINATION_PREFIX = "/app/";
    static final String CONNECTION_CHECK_DESTINATION = "/app/connection-check";
    static final int MAXIMUM_SUBSCRIPTIONS_PER_WINDOW = 60;
    private static final Duration SUBSCRIPTION_RATE_LIMIT_WINDOW = Duration.ofSeconds(10);

    private final MemberRepository memberRepository;
    private final PlayerRepository playerRepository;
    // A topic subscription reads membership and can lock the group or session row to mark a reconnect.
    private final RateLimiterRegistry subscriptionRateLimiter =
            new RateLimiterRegistry(MAXIMUM_SUBSCRIPTIONS_PER_WINDOW, SUBSCRIPTION_RATE_LIMIT_WINDOW);

    @Override
    public Message<?> preSend(@NonNull Message<?> message, @NonNull MessageChannel channel) {
        StompHeaderAccessor accessor = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
        if (accessor == null) {
            return message;
        }
        StompCommand command = accessor.getCommand();
        if (StompCommand.SUBSCRIBE.equals(command) && !isAllowed(accessor.getDestination(), accessor.getUser())) {
            throw new MessagingException("Not allowed to subscribe to " + accessor.getDestination());
        }
        if (isMessageFrame(command) && !isApplicationDestination(accessor.getDestination())) {
            throw new MessagingException("Not allowed to send to " + accessor.getDestination());
        }
        return message;
    }

    private boolean isMessageFrame(StompCommand command) {
        return StompCommand.SEND.equals(command) || StompCommand.MESSAGE.equals(command);
    }

    private boolean isApplicationDestination(String destination) {
        return destination != null && destination.startsWith(APPLICATION_DESTINATION_PREFIX);
    }

    private boolean isAllowed(String destination, Principal principal) {
        Optional<Long> userId = userIdOf(principal);
        if (destination == null || userId.isEmpty()) {
            return false;
        }
        if (destination.startsWith(USER_DESTINATION_PREFIX) || CONNECTION_CHECK_DESTINATION.equals(destination)) {
            return true;
        }
        if (!subscriptionRateLimiter.tryConsume(String.valueOf(userId.get()))) {
            return false;
        }
        Optional<Long> groupId = GroupDestinations.groupIdFromTopic(destination);
        if (groupId.isPresent()) {
            return memberRepository.existsByGroupIdAndUserId(groupId.get(), userId.get());
        }
        Optional<Long> sessionId = SessionDestinations.sessionIdFromTopic(destination);
        return sessionId.isPresent()
                && (playerRepository.existsBySessionIdAndUserId(sessionId.get(), userId.get())
                || memberRepository.existsTvOfSession(sessionId.get(), userId.get()));
    }

    private Optional<Long> userIdOf(Principal principal) {
        if (principal instanceof Authentication authentication
                && authentication.getPrincipal() instanceof UserPrincipal userPrincipal) {
            return Optional.of(userPrincipal.getUser().getId());
        }
        return Optional.empty();
    }
}
