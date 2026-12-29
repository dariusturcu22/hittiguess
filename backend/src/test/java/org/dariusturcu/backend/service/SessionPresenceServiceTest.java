package org.dariusturcu.backend.service;

import org.dariusturcu.backend.model.group.AudioCheckStatus;
import org.dariusturcu.backend.model.group.DjMode;
import org.dariusturcu.backend.model.group.PlayMode;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.PlayerStatus;
import org.dariusturcu.backend.model.session.Round;
import org.dariusturcu.backend.model.session.RoundStatus;
import org.dariusturcu.backend.model.session.SessionStatus;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.dariusturcu.backend.repository.PlayerRepository;
import org.dariusturcu.backend.repository.RoundRepository;
import org.dariusturcu.backend.websocket.SessionEventType;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SessionPresenceServiceTest {

    private static final long SESSION_ID = 1L;
    private static final long GROUP_ID = 2L;
    private static final long ROUND_ID = 3L;
    private static final long FIRST_PLAYER_ID = 4L;
    private static final long FIRST_USER_ID = 14L;
    private static final long SECOND_PLAYER_ID = 5L;
    private static final long SECOND_USER_ID = 15L;
    private static final long THIRD_PLAYER_ID = 6L;
    private static final long THIRD_USER_ID = 16L;

    @Mock
    private GameSessionStore gameSessionStore;
    @Mock
    private GameSessionRepository gameSessionRepository;
    @Mock
    private PlayerRepository playerRepository;
    @Mock
    private RoundRepository roundRepository;
    @Mock
    private GameSessionRoundEngine gameSessionRoundEngine;
    @Mock
    private SessionLifecycleService sessionLifecycleService;
    @Mock
    private SessionAudioPauseService sessionAudioPauseService;
    @Mock
    private GroupService groupService;

    private SessionPresenceService service;
    private GameSession session;
    private Player firstPlayer;
    private Player secondPlayer;
    private Player thirdPlayer;

    @BeforeEach
    void setUp() {
        service = new SessionPresenceService(gameSessionStore, gameSessionRepository, playerRepository,
                roundRepository, gameSessionRoundEngine, sessionLifecycleService, sessionAudioPauseService,
                groupService);
        session = new GameSession();
        session.setId(SESSION_ID);
        session.setGroupId(GROUP_ID);
        session.setStatus(SessionStatus.IN_PROGRESS);
        session.setDjMode(DjMode.ROTATING);
        firstPlayer = player(FIRST_PLAYER_ID, FIRST_USER_ID, 0);
        secondPlayer = player(SECOND_PLAYER_ID, SECOND_USER_ID, 1);
        thirdPlayer = player(THIRD_PLAYER_ID, THIRD_USER_ID, 2);
        lenient().when(gameSessionStore.lockAndGetSession(SESSION_ID)).thenReturn(session);
        lenient().when(gameSessionStore.findPlayerByUserId(session, FIRST_USER_ID)).thenReturn(firstPlayer);
        lenient().when(gameSessionStore.findPlayerByUserId(session, SECOND_USER_ID)).thenReturn(secondPlayer);
        lenient().when(playerRepository.save(any(Player.class))).thenAnswer(invocation -> invocation.getArgument(0));
    }

    @Test
    void disconnectMarksThePlayerAndStartsTheZeroConnectedClockOnlyWhenTheLastPlayerDrops() {
        firstPlayer.setConnected(true);
        secondPlayer.setConnected(true);

        service.disconnectPlayer(SESSION_ID, FIRST_USER_ID, () -> false);

        assertThat(firstPlayer.isConnected()).isFalse();
        assertThat(firstPlayer.getDisconnectedAt()).isNotNull();
        assertThat(session.getZeroConnectedSince()).isNull();
        verify(gameSessionRepository, never()).save(session);

        secondPlayer.setConnected(false);
        thirdPlayer.setConnected(false);
        service.disconnectPlayer(SESSION_ID, FIRST_USER_ID, () -> false);

        assertThat(session.getZeroConnectedSince()).isNotNull();
        verify(gameSessionRepository).save(session);
    }

    @Test
    void disconnectDoesNothingWhileAnotherSocketStaysOpen() {
        service.disconnectPlayer(SESSION_ID, FIRST_USER_ID, () -> true);

        assertThat(firstPlayer.isConnected()).isTrue();
        verify(playerRepository, never()).save(any(Player.class));
    }

    @Test
    void reconnectWithAnOpenSocketRestoresThePlayerAndClearsTheZeroConnectedClock() {
        firstPlayer.setConnected(false);
        firstPlayer.setDisconnectedAt(GameSessionTime.now());
        session.setZeroConnectedSince(GameSessionTime.now());

        service.reconnectPlayer(SESSION_ID, FIRST_USER_ID, () -> false);
        assertThat(firstPlayer.isConnected()).isFalse();

        service.reconnectPlayer(SESSION_ID, FIRST_USER_ID, () -> true);

        assertThat(firstPlayer.isConnected()).isTrue();
        assertThat(firstPlayer.getDisconnectedAt()).isNull();
        assertThat(session.getZeroConnectedSince()).isNull();
        verify(gameSessionRepository).save(session);
    }

    @Test
    void leaveGameLeavesTheSessionAndRemovesTheGroupMembership() {
        service.leaveGame(SESSION_ID, FIRST_USER_ID);

        assertThat(firstPlayer.getStatus()).isEqualTo(PlayerStatus.LEFT);
        verify(groupService).leaveGroupMembershipIfPresent(GROUP_ID, FIRST_USER_ID);
    }

    @Test
    void anActivePlayerLeavingAnUnlockedTurnScoresTheSkippedTurn() {
        Round round = awaitingRound(RoundStatus.AWAITING_PLACEMENT);
        round.setActivePlayer(firstPlayer);
        round.setDjPlayer(secondPlayer);
        when(gameSessionStore.getCurrentRound(session)).thenReturn(round);

        service.leavePlayer(SESSION_ID, FIRST_USER_ID);

        assertThat(firstPlayer.getStatus()).isEqualTo(PlayerStatus.LEFT);
        assertThat(round.getPlacementCorrect()).isFalse();
        assertThat(round.getPlacedPosition()).isNull();
        verify(roundRepository).save(round);
        verify(gameSessionRoundEngine).scoreRoundEffect(ROUND_ID);
        verify(sessionAudioPauseService).reevaluateAudioPause(session);
        verify(gameSessionStore, never()).publishRoundEvent(any(), any(), any());
    }

    @Test
    void aBettorWhoLeavesTriggersTheCheckWhetherEveryoneDecided() {
        Round round = awaitingRound(RoundStatus.BETTING);
        round.setActivePlayer(secondPlayer);
        round.setDjPlayer(thirdPlayer);
        when(gameSessionStore.getCurrentRound(session)).thenReturn(round);

        service.leavePlayer(SESSION_ID, FIRST_USER_ID);

        verify(gameSessionRoundEngine).closeBettingIfEveryoneDecided(round);
    }

    @Test
    void aPausedGameKeepsBettingOpenWhenABettorLeaves() {
        Round round = awaitingRound(RoundStatus.BETTING);
        round.setActivePlayer(secondPlayer);
        round.setDjPlayer(thirdPlayer);
        when(gameSessionStore.getCurrentRound(session)).thenReturn(round);
        when(sessionAudioPauseService.isPaused(session)).thenReturn(true);

        service.leavePlayer(SESSION_ID, FIRST_USER_ID);

        verify(gameSessionRoundEngine, never()).closeBettingIfEveryoneDecided(any());
    }

    @Test
    void aDjLeavingHandsTheRoundDjRoleToAnotherActivePlayer() {
        Round round = awaitingRound(RoundStatus.AWAITING_PLACEMENT);
        round.setActivePlayer(firstPlayer);
        round.setDjPlayer(secondPlayer);
        when(gameSessionStore.getCurrentRound(session)).thenReturn(round);

        service.leavePlayer(SESSION_ID, SECOND_USER_ID);

        assertThat(secondPlayer.getStatus()).isEqualTo(PlayerStatus.LEFT);
        assertThat(round.getDjPlayer()).isSameAs(thirdPlayer);
        verify(roundRepository).save(round);
        verify(gameSessionStore).publishRoundEvent(SessionEventType.PLAYER_LEFT, session, round);
    }

    @Test
    void aFixedDjLeavingHandsTheStoredFixedDjRoleToACapablePlayer() {
        session.setDjMode(DjMode.FIXED);
        session.setFixedDjPlayerId(SECOND_PLAYER_ID);
        secondPlayer.setCanDj(true);
        thirdPlayer.setCanDj(true);
        thirdPlayer.setAudioStatus(AudioCheckStatus.NOT_SHARED);
        Round round = awaitingRound(RoundStatus.COUNTDOWN);
        round.setActivePlayer(firstPlayer);
        round.setDjPlayer(secondPlayer);
        when(gameSessionStore.getCurrentRound(session)).thenReturn(round);

        service.leavePlayer(SESSION_ID, SECOND_USER_ID);

        assertThat(session.getFixedDjPlayerId()).isEqualTo(THIRD_PLAYER_ID);
        assertThat(thirdPlayer.getAudioStatus()).isEqualTo(AudioCheckStatus.NOT_SHARED);
        assertThat(thirdPlayer.getAudioCaptureId()).isNull();
        verify(gameSessionRepository).save(session);
    }

    @Test
    void aFixedDjLeavingARoomGameHandsTheRoleOnWithoutAnyAudioState() {
        session.setPlayMode(PlayMode.ROOM);
        session.setDjMode(DjMode.FIXED);
        session.setFixedDjPlayerId(SECOND_PLAYER_ID);
        firstPlayer.setCanDj(false);
        secondPlayer.setCanDj(false);
        thirdPlayer.setCanDj(false);
        Round round = awaitingRound(RoundStatus.COUNTDOWN);
        round.setActivePlayer(firstPlayer);
        round.setDjPlayer(secondPlayer);
        when(gameSessionStore.getCurrentRound(session)).thenReturn(round);

        service.leavePlayer(SESSION_ID, SECOND_USER_ID);

        assertThat(session.getFixedDjPlayerId()).isEqualTo(THIRD_PLAYER_ID);
        assertThat(thirdPlayer.getAudioStatus()).isNull();
    }

    private Round awaitingRound(RoundStatus status) {
        Round round = new Round();
        round.setId(ROUND_ID);
        round.setSession(session);
        round.setRoundNumber(1);
        round.setGameRoundNumber(1);
        round.setStatus(status);
        return round;
    }

    private Player player(long playerId, long userId, int turnOrder) {
        User user = new User();
        user.setId(userId);
        user.setUsername("user-" + userId);
        Player player = new Player();
        player.setId(playerId);
        player.setUser(user);
        player.setDisplayName("Player " + playerId);
        player.setTurnOrder(turnOrder);
        player.setStatus(PlayerStatus.ACTIVE);
        player.setConnected(true);
        player.setCanDj(true);
        session.addPlayer(player);
        return player;
    }
}
