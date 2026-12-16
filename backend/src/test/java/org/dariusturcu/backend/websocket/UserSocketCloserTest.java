package org.dariusturcu.backend.websocket;

import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.security.UserPrincipal;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.WebSocketSession;

import java.security.Principal;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

@ExtendWith(MockitoExtension.class)
class UserSocketCloserTest {

    private static final Long REVOKED_USER_ID = 5L;
    private static final Long OTHER_USER_ID = 6L;

    @Mock
    private WebSocketHandler innerHandler;

    private UserSocketCloser userSocketCloser;
    private WebSocketHandler decoratedHandler;

    @BeforeEach
    void setUp() {
        userSocketCloser = new UserSocketCloser();
        decoratedHandler = userSocketCloser.decorate(innerHandler);
    }

    private Principal principalOf(Long userId) {
        User user = new User();
        user.setId(userId);
        user.setRole(Role.USER);
        return new UsernamePasswordAuthenticationToken(new UserPrincipal(user), null, null);
    }

    private WebSocketSession openSocket(String socketId, Long userId) throws Exception {
        WebSocketSession socket = mock(WebSocketSession.class);
        lenient().when(socket.getId()).thenReturn(socketId);
        lenient().when(socket.getPrincipal()).thenReturn(principalOf(userId));
        decoratedHandler.afterConnectionEstablished(socket);
        return socket;
    }

    @Test
    void closesEveryStillOpenSocketOfTheUserAndNoOtherSocket() throws Exception {
        WebSocketSession firstSocket = openSocket("first-socket", REVOKED_USER_ID);
        WebSocketSession secondSocket = openSocket("second-socket", REVOKED_USER_ID);
        WebSocketSession closedSocket = openSocket("closed-socket", REVOKED_USER_ID);
        WebSocketSession otherSocket = openSocket("other-socket", OTHER_USER_ID);
        decoratedHandler.afterConnectionClosed(closedSocket, CloseStatus.NORMAL);

        userSocketCloser.closeSocketsOfUser(REVOKED_USER_ID);

        verify(firstSocket).close(CloseStatus.POLICY_VIOLATION);
        verify(secondSocket).close(CloseStatus.POLICY_VIOLATION);
        verify(closedSocket, never()).close(any());
        verify(otherSocket, never()).close(any());
    }
}
