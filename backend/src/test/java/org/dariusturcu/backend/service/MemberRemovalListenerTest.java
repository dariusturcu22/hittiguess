package org.dariusturcu.backend.service;

import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.SessionStatus;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.dariusturcu.backend.websocket.GroupMemberRemovedEvent;
import org.junit.jupiter.api.Test;

import java.util.Optional;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class MemberRemovalListenerTest {

    private static final long GROUP_ID = 10L;
    private static final long SESSION_ID = 20L;
    private static final long PLAYING_USER_ID = 1L;
    private static final long ABSENT_USER_ID = 2L;

    private final GuestService guestService = mock(GuestService.class);
    private final SessionPresenceService presenceService = mock(SessionPresenceService.class);
    private final GameSessionRepository sessionRepository = mock(GameSessionRepository.class);
    private final MemberRemovalListener listener =
            new MemberRemovalListener(guestService, presenceService, sessionRepository);

    @Test
    void aRemovedPlayerLeavesTheRunningGame() {
        runningSession();

        listener.onMemberRemoved(new GroupMemberRemovedEvent(GROUP_ID, PLAYING_USER_ID));

        verify(presenceService).leavePlayer(SESSION_ID, PLAYING_USER_ID);
    }

    @Test
    void aMemberWhoIsNotPlayingLeavesTheGameAlone() {
        runningSession();

        listener.onMemberRemoved(new GroupMemberRemovedEvent(GROUP_ID, ABSENT_USER_ID));

        verify(presenceService, never()).leavePlayer(any(), any());
    }

    private void runningSession() {
        User user = new User();
        user.setId(PLAYING_USER_ID);
        Player player = new Player();
        player.setUser(user);
        GameSession session = new GameSession();
        session.setId(SESSION_ID);
        session.setStatus(SessionStatus.IN_PROGRESS);
        session.addPlayer(player);
        when(sessionRepository.findByGroupId(GROUP_ID)).thenReturn(Optional.of(session));
    }
}
