package org.dariusturcu.backend.websocket;

import lombok.NonNull;
import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.exception.AccountSuspendedException;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.CustomUserDetailsService;
import org.dariusturcu.backend.security.UserPrincipal;
import org.dariusturcu.backend.security.util.JwtUtil;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.MessagingException;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Component;

import java.security.Principal;
import java.util.Map;

// Authenticates STOMP CONNECT frames from the native Bearer header or handshake cookie attribute.
// Throwing from preSend rejects the connection with a STOMP ERROR frame.
@Component
@RequiredArgsConstructor
public class StompAuthenticationChannelInterceptor implements ChannelInterceptor {

    private static final String AUTHORIZATION_HEADER = "Authorization";
    private static final String BEARER_PREFIX = "Bearer ";

    private final JwtUtil jwtUtil;
    private final CustomUserDetailsService userDetailsService;
    private final UserRepository userRepository;

    @Override
    public Message<?> preSend(@NonNull Message<?> message, @NonNull MessageChannel channel) {
        StompHeaderAccessor accessor = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
        if (accessor != null && StompCommand.CONNECT.equals(accessor.getCommand())) {
            if (accessor.getUser() == null) {
                accessor.setUser(authenticate(accessor));
            }
            refuseSuspendedAccount(accessor.getUser());
        }
        return message;
    }

    // The principal of the handshake can predate a suspension, and a socket opened while the
    // suspension commits is not yet authenticated when the open sockets are closed.
    private void refuseSuspendedAccount(Principal principal) {
        if (principal instanceof Authentication authentication
                && authentication.getPrincipal() instanceof UserPrincipal userPrincipal
                && userRepository.existsByIdAndSuspendedAtIsNotNull(userPrincipal.getUser().getId())) {
            throw new MessagingException(AccountSuspendedException.MESSAGE);
        }
    }

    private Authentication authenticate(StompHeaderAccessor accessor) {
        String token = extractToken(accessor);
        if (token == null) {
            throw new MessagingException("Missing authentication token on STOMP CONNECT");
        }

        try {
            UserPrincipal userDetails = userDetailsService.loadUserById(jwtUtil.extractUserId(token));
            if (!jwtUtil.validateToken(token, userDetails)) {
                throw new MessagingException("Invalid or expired authentication token");
            }
            return new UsernamePasswordAuthenticationToken(userDetails, null, userDetails.getAuthorities());
        } catch (MessagingException exception) {
            throw exception;
        } catch (Exception exception) {
            throw new MessagingException("WebSocket authentication failed", exception);
        }
    }

    private String extractToken(StompHeaderAccessor accessor) {
        String header = accessor.getFirstNativeHeader(AUTHORIZATION_HEADER);
        if (header != null && header.startsWith(BEARER_PREFIX)) {
            return header.substring(BEARER_PREFIX.length());
        }
        Map<String, Object> sessionAttributes = accessor.getSessionAttributes();
        if (sessionAttributes == null) {
            return null;
        }
        return (String) sessionAttributes.get(JwtCookieHandshakeInterceptor.ACCESS_TOKEN_ATTRIBUTE);
    }
}
