package org.dariusturcu.backend.websocket;

import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.security.UserPrincipal;
import org.dariusturcu.backend.service.GroupService;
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

@ExtendWith(MockitoExtension.class)
class GroupSessionEventListenerTest {

    private static final Long GROUP_ID = 42L;
    private static final Long MEMBER_USER_ID = 7L;
    private static final String FIRST_SESSION_ID = "session-1";
    private static final String SECOND_SESSION_ID = "session-2";

    @Mock
    private GroupService groupService;

    private GroupPresenceRegistry presenceRegistry;
    private GroupSessionEventListener listener;

    @BeforeEach
    void setUp() {
        presenceRegistry = new GroupPresenceRegistry();
        listener = new GroupSessionEventListener(presenceRegistry, groupService);
    }

    private Message<byte[]> subscribeMessage(String sessionId, String destination) {
        StompHeaderAccessor accessor = StompHeaderAccessor.create(StompCommand.SUBSCRIBE);
        accessor.setSessionId(sessionId);
        accessor.setDestination(destination);
        accessor.setLeaveMutable(true);
        return MessageBuilder.createMessage(new byte[0], accessor.getMessageHeaders());
    }

    private Message<byte[]> disconnectMessage(String sessionId) {
        StompHeaderAccessor accessor = StompHeaderAccessor.create(StompCommand.DISCONNECT);
        accessor.setSessionId(sessionId);
        accessor.setLeaveMutable(true);
        return MessageBuilder.createMessage(new byte[0], accessor.getMessageHeaders());
    }

    private Authentication authenticationFor(Long userId) {
        User user = new User();
        user.setId(userId);
        user.setUsername("member-" + userId);
        user.setRole(Role.USER);
        return new UsernamePasswordAuthenticationToken(new UserPrincipal(user), null, null);
    }

    private SessionDisconnectEvent disconnectEvent(String sessionId, Authentication authentication) {
        return new SessionDisconnectEvent(
                this, disconnectMessage(sessionId), sessionId, CloseStatus.NORMAL, authentication);
    }

    private void subscribe(String sessionId, Authentication authentication) {
        listener.handleSubscribe(new SessionSubscribeEvent(
                this, subscribeMessage(sessionId, GroupDestinations.membershipTopic(GROUP_ID)), authentication));
    }

    @Test
    void subscribingToAGroupsMembershipTopicRegistersTheSessionForItsMember() {
        subscribe(FIRST_SESSION_ID, authenticationFor(MEMBER_USER_ID));

        assertThat(presenceRegistry.hasOpenSocket(GROUP_ID, MEMBER_USER_ID)).isTrue();
        verify(groupService).reconnectMember(eq(GROUP_ID), eq(MEMBER_USER_ID), any(BooleanSupplier.class));
    }

    @Test
    void subscribingToAnUnrelatedDestinationRegistersNothing() {
        SessionSubscribeEvent event = new SessionSubscribeEvent(
                this, subscribeMessage(FIRST_SESSION_ID, GroupDestinations.chatTopic(GROUP_ID)),
                authenticationFor(MEMBER_USER_ID));

        listener.handleSubscribe(event);

        assertThat(presenceRegistry.hasOpenSocket(GROUP_ID, MEMBER_USER_ID)).isFalse();
        verifyNoInteractions(groupService);
    }

    @Test
    void subscribingWithoutAnAuthenticatedUserRegistersNothing() {
        SessionSubscribeEvent event = new SessionSubscribeEvent(
                this, subscribeMessage(FIRST_SESSION_ID, GroupDestinations.membershipTopic(GROUP_ID)));

        listener.handleSubscribe(event);

        assertThat(presenceRegistry.hasOpenSocket(GROUP_ID, MEMBER_USER_ID)).isFalse();
        verifyNoInteractions(groupService);
    }

    @Test
    void closingOneOfTwoSocketsKeepsTheMemberConnected() {
        Authentication authentication = authenticationFor(MEMBER_USER_ID);
        subscribe(FIRST_SESSION_ID, authentication);
        subscribe(SECOND_SESSION_ID, authentication);

        listener.handleDisconnect(disconnectEvent(FIRST_SESSION_ID, authentication));

        verify(groupService, never()).disconnectMember(anyLong(), anyLong(), any(BooleanSupplier.class));
        assertThat(presenceRegistry.hasOpenSocket(GROUP_ID, MEMBER_USER_ID)).isTrue();
    }

    @Test
    void closingTheLastSocketDisconnectsTheMember() {
        Authentication authentication = authenticationFor(MEMBER_USER_ID);
        subscribe(FIRST_SESSION_ID, authentication);
        subscribe(SECOND_SESSION_ID, authentication);

        listener.handleDisconnect(disconnectEvent(FIRST_SESSION_ID, authentication));
        listener.handleDisconnect(disconnectEvent(SECOND_SESSION_ID, authentication));

        verify(groupService, times(1)).disconnectMember(
                eq(GROUP_ID), eq(MEMBER_USER_ID), any(BooleanSupplier.class));
        assertThat(presenceRegistry.hasOpenSocket(GROUP_ID, MEMBER_USER_ID)).isFalse();
    }

    @Test
    void theDisconnectCheckReportsNoOtherOpenSocket() {
        Authentication authentication = authenticationFor(MEMBER_USER_ID);
        subscribe(FIRST_SESSION_ID, authentication);

        listener.handleDisconnect(disconnectEvent(FIRST_SESSION_ID, authentication));

        ArgumentCaptor<BooleanSupplier> captor = ArgumentCaptor.forClass(BooleanSupplier.class);
        verify(groupService).disconnectMember(eq(GROUP_ID), eq(MEMBER_USER_ID), captor.capture());
        assertThat(captor.getValue().getAsBoolean()).isFalse();
    }

    @Test
    void theReconnectCheckReportsAnOpenSocket() {
        subscribe(FIRST_SESSION_ID, authenticationFor(MEMBER_USER_ID));

        ArgumentCaptor<BooleanSupplier> captor = ArgumentCaptor.forClass(BooleanSupplier.class);
        verify(groupService).reconnectMember(eq(GROUP_ID), eq(MEMBER_USER_ID), captor.capture());
        assertThat(captor.getValue().getAsBoolean()).isTrue();
    }

    @Test
    void disconnectingAnUnregisteredSessionCallsNothing() {
        listener.handleDisconnect(disconnectEvent(FIRST_SESSION_ID, authenticationFor(MEMBER_USER_ID)));

        verifyNoInteractions(groupService);
    }
}
