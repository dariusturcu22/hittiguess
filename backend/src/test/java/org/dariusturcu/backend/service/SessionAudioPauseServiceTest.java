package org.dariusturcu.backend.service;

import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.model.group.AudioCheckStatus;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.PlayerStatus;
import org.dariusturcu.backend.model.session.Round;
import org.dariusturcu.backend.model.session.RoundStatus;
import org.dariusturcu.backend.model.session.RoundTiming;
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

import java.time.Instant;
import java.util.ArrayList;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SessionAudioPauseServiceTest {

    private static final long SESSION_ID = 1L;
    private static final long ROUND_ID = 2L;
    private static final long USER_ID = 3L;
    private static final long PLAYER_ID = 4L;
    private static final String CAPTURE_ID = "capture-one";

    @Mock
    private GameSessionStore gameSessionStore;
    @Mock
    private GameSessionRepository gameSessionRepository;
    @Mock
    private RoundRepository roundRepository;
    @Mock
    private PlayerRepository playerRepository;
    @Mock
    private PlayModePolicy playModePolicy;

    private SessionAudioPauseService service;
    private GameSession session;
    private Player player;

    @BeforeEach
    void setUp() {
        service = new SessionAudioPauseService(gameSessionStore, gameSessionRepository, roundRepository,
                playerRepository, playModePolicy);
        session = session();
        player = player(session, PLAYER_ID, USER_ID, 0);
        lenient().when(gameSessionStore.lockAndGetSession(SESSION_ID)).thenReturn(session);
        lenient().when(gameSessionStore.findPlayerByUserId(session, USER_ID)).thenReturn(player);
    }

    @Test
    void aRequiredSharerLosingTheirSharePausesTheSession() {
        player.setAudioStatus(AudioCheckStatus.OK);
        when(playModePolicy.pausesForAudio(session)).thenReturn(true);

        service.reportPlayerAudioStatus(SESSION_ID, USER_ID, AudioCheckStatus.NOT_SHARED, CAPTURE_ID);

        assertThat(player.getAudioStatus()).isEqualTo(AudioCheckStatus.NOT_SHARED);
        assertThat(player.getAudioCaptureId()).isNull();
        assertThat(session.getPausedAt()).isNotNull();
        verify(gameSessionStore).publishSessionEvent(SessionEventType.SESSION_PAUSED, session);
        verify(playerRepository).save(player);
    }

    @Test
    void aResumeClearsThePauseAndRestartsTheCurrentPhaseDeadline() {
        session.setPausedAt(Instant.now().minusSeconds(60));
        Round round = new Round();
        round.setId(ROUND_ID);
        round.setSession(session);
        round.setStatus(RoundStatus.COUNTDOWN);
        Instant staleLockIn = Instant.now().minusSeconds(30);
        round.setLockedInAt(staleLockIn);
        when(playModePolicy.pausesForAudio(session)).thenReturn(false);
        when(gameSessionStore.getCurrentRound(session)).thenReturn(round);

        boolean changed = service.reevaluateAudioPause(session);

        assertThat(changed).isTrue();
        assertThat(session.getPausedAt()).isNull();
        assertThat(round.getLockedInAt()).isAfter(staleLockIn);
        assertThat(round.getLockedInAt()).isBeforeOrEqualTo(Instant.now());
        verify(roundRepository).save(round);
        verify(gameSessionStore).publishSessionEvent(SessionEventType.SESSION_RESUMED, session);
    }

    @Test
    void aResumeRestartsThePlacementDeadlineAndActivePlayerDisconnectClock() {
        session.setPausedAt(Instant.now().minusSeconds(60));
        player.setDisconnectedAt(Instant.now().minusSeconds(300));
        Round round = new Round();
        round.setId(ROUND_ID);
        round.setSession(session);
        round.setStatus(RoundStatus.AWAITING_PLACEMENT);
        round.setActivePlayer(player);
        round.setPlacementEndsAt(Instant.now().minusSeconds(10));
        when(playModePolicy.pausesForAudio(session)).thenReturn(false);
        when(gameSessionStore.getCurrentRound(session)).thenReturn(round);

        service.reevaluateAudioPause(session);

        assertThat(round.getPlacementEndsAt()).isAfter(Instant.now().plus(RoundTiming.PLACEMENT_WINDOW).minusSeconds(5));
        assertThat(player.getDisconnectedAt()).isEqualTo(round.getPlacementEndsAt().minus(RoundTiming.PLACEMENT_WINDOW));
        verify(playerRepository).save(player);
    }

    @Test
    void anUnplayableReportOrFinishedSessionIsRefused() {
        assertThatThrownBy(() -> service.reportPlayerAudioStatus(SESSION_ID, USER_ID, AudioCheckStatus.CANNOT_SHARE))
                .isInstanceOf(IllegalArgumentException.class);

        session.setStatus(SessionStatus.COMPLETED);
        assertThatThrownBy(() -> service.reportPlayerAudioStatus(SESSION_ID, USER_ID, AudioCheckStatus.OK))
                .isInstanceOf(ConflictException.class);
    }

    @Test
    void aRequiredDjWhoStaysDisconnectedLosesTheirShareAndPausesTheSession() {
        Instant disconnectedAt = Instant.now().minusSeconds(60);
        player.setDisconnectedAt(disconnectedAt);
        player.setAudioStatus(AudioCheckStatus.OK);
        when(playModePolicy.requiresAudioShare(session, player)).thenReturn(true);
        when(playModePolicy.pausesForAudio(session)).thenReturn(true);
        when(playerRepository.findById(PLAYER_ID)).thenReturn(Optional.of(player));

        service.djDisconnectTimeoutEffect(PLAYER_ID, disconnectedAt);

        assertThat(player.getAudioStatus()).isEqualTo(AudioCheckStatus.NOT_SHARED);
        assertThat(player.getAudioCaptureId()).isNull();
        assertThat(session.getPausedAt()).isNotNull();
        verify(gameSessionStore).lockSessionOfPlayer(PLAYER_ID);
        verify(playerRepository).save(player);
        verify(gameSessionStore).publishSessionEvent(SessionEventType.SESSION_PAUSED, session);
    }

    @Test
    void aStaleDisconnectTimeoutOrAnOptionalSharerDoesNothing() {
        Instant disconnectedAt = Instant.now().minusSeconds(60);
        player.setDisconnectedAt(disconnectedAt.plusSeconds(1));
        when(playerRepository.findById(PLAYER_ID)).thenReturn(Optional.of(player));

        service.djDisconnectTimeoutEffect(PLAYER_ID, disconnectedAt);

        player.setDisconnectedAt(disconnectedAt);
        when(playModePolicy.requiresAudioShare(session, player)).thenReturn(false);
        service.djDisconnectTimeoutEffect(PLAYER_ID, disconnectedAt);

        verify(playerRepository, never()).save(player);
        assertThat(session.getPausedAt()).isNull();
    }

    private GameSession session() {
        GameSession session = new GameSession();
        session.setId(SESSION_ID);
        session.setStatus(SessionStatus.IN_PROGRESS);
        session.setPlayers(new ArrayList<>());
        return session;
    }

    private Player player(GameSession session, long id, long userId, int turnOrder) {
        User user = new User();
        user.setId(userId);
        user.setUsername("user-" + userId);
        Player player = new Player();
        player.setId(id);
        player.setUser(user);
        player.setSession(session);
        player.setTurnOrder(turnOrder);
        player.setStatus(PlayerStatus.ACTIVE);
        session.getPlayers().add(player);
        return player;
    }
}
