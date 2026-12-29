package org.dariusturcu.backend.websocket;

import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.PlayerRepository;
import org.dariusturcu.backend.security.UserPrincipal;
import org.dariusturcu.backend.service.GameSessionService;
import org.dariusturcu.backend.service.GroupService;
import org.dariusturcu.backend.websocket.PresenceRegistry.Presence;
import org.dariusturcu.backend.websocket.PresenceRegistry.PresenceScope;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.messaging.Message;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.MessageBuilder;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.messaging.SessionDisconnectEvent;
import org.springframework.web.socket.messaging.SessionSubscribeEvent;

import java.util.function.BooleanSupplier;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class PresenceEventListenerTest {

    private static final Long GROUP_ID = 42L;
    private static final Long SESSION_ID = 3L;
    private static final Long USER_ID = 7L;
    private static final String FIRST_SOCKET = "socket-1";
    private static final String SECOND_SOCKET = "socket-2";
    private static final String THIRD_SOCKET = "socket-3";
    private static final Presence GROUP_PRESENCE = new Presence(PresenceScope.GROUP, GROUP_ID, USER_ID);
    private static final Presence GAME_PRESENCE = new Presence(PresenceScope.GAME_SESSION, SESSION_ID, USER_ID);

    @Mock
    private GroupService groupService;
    @Mock
    private GameSessionService gameSessionService;
    @Mock
    private PlayerRepository playerRepository;

    private final PresenceRegistry presenceRegistry = new PresenceRegistry();
    private PresenceEventListener listener;
    private Authentication subscriber;

    @BeforeEach
    void setUp() {
        listener = new PresenceEventListener(presenceRegistry, groupService, gameSessionService, playerRepository);
        User user = new User();
        user.setId(USER_ID);
        user.setUsername("subscriber");
        user.setRole(Role.USER);
        subscriber = new UsernamePasswordAuthenticationToken(new UserPrincipal(user), null, null);
    }

    private Message<byte[]> message(StompCommand command, String socketId, String destination) {
        StompHeaderAccessor accessor = StompHeaderAccessor.create(command);
        accessor.setSessionId(socketId);
        if (destination != null) {
            accessor.setDestination(destination);
        }
        accessor.setLeaveMutable(true);
        return MessageBuilder.createMessage(new byte[0], accessor.getMessageHeaders());
    }

    private void subscribe(String socketId, String destination) {
        listener.handleSubscribe(new SessionSubscribeEvent(
                this, message(StompCommand.SUBSCRIBE, socketId, destination), subscriber));
    }

    private void subscribeToGroup(String socketId) {
        subscribe(socketId, GroupDestinations.membershipTopic(GROUP_ID));
    }

    private void subscribeToRounds(String socketId) {
        when(playerRepository.existsBySessionIdAndUserId(SESSION_ID, USER_ID)).thenReturn(true);
        subscribe(socketId, SessionDestinations.roundTopic(SESSION_ID));
    }

    private void close(String socketId) {
        listener.handleDisconnect(new SessionDisconnectEvent(
                this, message(StompCommand.DISCONNECT, socketId, null), socketId, CloseStatus.NORMAL, subscriber));
    }

    @Test
    void aMembershipSubscriptionReconnectsTheMember() {
        subscribeToGroup(FIRST_SOCKET);

        assertThat(presenceRegistry.hasOpenSocket(GROUP_PRESENCE)).isTrue();
        ArgumentCaptor<BooleanSupplier> presenceCheck = ArgumentCaptor.forClass(BooleanSupplier.class);
        verify(groupService).reconnectMember(eq(GROUP_ID), eq(USER_ID), presenceCheck.capture());
        assertThat(presenceCheck.getValue().getAsBoolean()).isTrue();
    }

    @Test
    void aSubscriptionThatIsHandledAfterItsSocketClosedRegistersNothing() {
        close(FIRST_SOCKET);
        subscribeToGroup(FIRST_SOCKET);

        assertThat(presenceRegistry.hasOpenSocket(GROUP_PRESENCE)).isFalse();
        verifyNoInteractions(groupService);

        subscribeToGroup(SECOND_SOCKET);
        assertThat(presenceRegistry.hasOpenSocket(GROUP_PRESENCE)).isTrue();
    }

    @Test
    void aPlayersRoundSubscriptionReconnectsThePlayer() {
        subscribeToRounds(FIRST_SOCKET);

        assertThat(presenceRegistry.hasOpenSocket(GAME_PRESENCE)).isTrue();
        verify(gameSessionService).reconnectPlayer(eq(SESSION_ID), eq(USER_ID), any(BooleanSupplier.class));
        verifyNoInteractions(groupService);
    }

    @Test
    void aNonPlayersRoundSubscriptionRegistersNothing() {
        when(playerRepository.existsBySessionIdAndUserId(SESSION_ID, USER_ID)).thenReturn(false);

        subscribe(FIRST_SOCKET, SessionDestinations.roundTopic(SESSION_ID));

        assertThat(presenceRegistry.hasOpenSocket(GAME_PRESENCE)).isFalse();
        verifyNoInteractions(gameSessionService);
    }

    @Test
    void unrelatedDestinationsAndAnonymousSubscriptionsRegisterNothing() {
        subscribe(FIRST_SOCKET, GroupDestinations.chatTopic(GROUP_ID));
        listener.handleSubscribe(new SessionSubscribeEvent(
                this, message(StompCommand.SUBSCRIBE, SECOND_SOCKET, GroupDestinations.membershipTopic(GROUP_ID))));

        assertThat(presenceRegistry.hasOpenSocket(GROUP_PRESENCE)).isFalse();
        verifyNoInteractions(groupService, gameSessionService);
    }

    @Test
    void onlyTheLastOfSeveralSocketsDisconnectsAMember() {
        subscribeToGroup(FIRST_SOCKET);
        subscribeToGroup(SECOND_SOCKET);
        subscribeToGroup(THIRD_SOCKET);

        close(SECOND_SOCKET);
        close(FIRST_SOCKET);

        verify(groupService, never()).disconnectMember(anyLong(), anyLong(), any(BooleanSupplier.class));
        assertThat(presenceRegistry.hasOpenSocket(GROUP_PRESENCE)).isTrue();

        close(THIRD_SOCKET);

        verify(groupService, times(1)).disconnectMember(eq(GROUP_ID), eq(USER_ID), any(BooleanSupplier.class));
        assertThat(presenceRegistry.hasOpenSocket(GROUP_PRESENCE)).isFalse();
    }

    @Test
    void groupAndGamePresenceAreCountedApart() {
        subscribeToGroup(FIRST_SOCKET);
        subscribeToRounds(SECOND_SOCKET);

        close(SECOND_SOCKET);

        verify(gameSessionService).disconnectPlayer(eq(SESSION_ID), eq(USER_ID), any(BooleanSupplier.class));
        verify(groupService, never()).disconnectMember(anyLong(), anyLong(), any(BooleanSupplier.class));
    }

    @Test
    void oneSocketWithBothSubscriptionsLeavesBothScopesWhenItCloses() {
        subscribeToGroup(FIRST_SOCKET);
        subscribeToRounds(FIRST_SOCKET);

        close(FIRST_SOCKET);

        verify(groupService).disconnectMember(eq(GROUP_ID), eq(USER_ID), any(BooleanSupplier.class));
        verify(gameSessionService).disconnectPlayer(eq(SESSION_ID), eq(USER_ID), any(BooleanSupplier.class));
    }

    @Test
    void theDisconnectChecksPresenceAgainSoALaterSubscriptionCounts() {
        subscribeToRounds(FIRST_SOCKET);
        close(FIRST_SOCKET);
        ArgumentCaptor<BooleanSupplier> presenceCheck = ArgumentCaptor.forClass(BooleanSupplier.class);
        verify(gameSessionService).disconnectPlayer(eq(SESSION_ID), eq(USER_ID), presenceCheck.capture());
        assertThat(presenceCheck.getValue().getAsBoolean()).isFalse();

        subscribeToRounds(SECOND_SOCKET);

        assertThat(presenceCheck.getValue().getAsBoolean()).isTrue();
    }

    @Test
    void closingASocketThatNeverSubscribedDisconnectsNobody() {
        close(FIRST_SOCKET);

        verifyNoInteractions(groupService, gameSessionService);
    }
}
