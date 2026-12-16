package org.dariusturcu.backend.service;

import org.dariusturcu.backend.history.GameCompleted;
import org.dariusturcu.backend.history.GameHistoryService;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.PlayerCard;
import org.dariusturcu.backend.model.session.PlayerStatus;
import org.dariusturcu.backend.model.session.Round;
import org.dariusturcu.backend.model.session.RoundStatus;
import org.dariusturcu.backend.model.session.RoundTiming;
import org.dariusturcu.backend.model.session.SessionResultsDTO;
import org.dariusturcu.backend.model.session.SessionStatus;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.dariusturcu.backend.repository.PlayerRepository;
import org.dariusturcu.backend.repository.RoundRepository;
import org.dariusturcu.backend.websocket.SessionBroadcastEvent;
import org.dariusturcu.backend.websocket.SessionEventType;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anySet;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SessionLifecycleServiceTest {

    private static final long SESSION_ID = 1L;
    private static final long GROUP_ID = 2L;
    private static final long ROUND_ID = 3L;
    private static final long FIRST_PLAYER_ID = 4L;
    private static final long SECOND_PLAYER_ID = 5L;
    private static final long FIRST_USER_ID = 14L;
    private static final long SECOND_USER_ID = 15L;
    private static final int WIN_CONDITION_CARD_COUNT = 5;

    @Mock
    private GameSessionStore gameSessionStore;
    @Mock
    private GameSessionRepository gameSessionRepository;
    @Mock
    private PlayerRepository playerRepository;
    @Mock
    private RoundRepository roundRepository;
    @Mock
    private SessionResultsStore resultsStore;
    @Mock
    private ApplicationEventPublisher eventPublisher;
    @Mock
    private GroupSessionStateService groupSessionStateService;

    private SessionLifecycleService service;
    private GameSession session;
    private Player firstPlayer;
    private Player secondPlayer;

    @BeforeEach
    void setUp() {
        service = new SessionLifecycleService(gameSessionStore, gameSessionRepository, playerRepository,
                roundRepository, resultsStore, eventPublisher, groupSessionStateService);
        session = session();
        firstPlayer = player(session, FIRST_PLAYER_ID, FIRST_USER_ID, 0, WIN_CONDITION_CARD_COUNT);
        secondPlayer = player(session, SECOND_PLAYER_ID, SECOND_USER_ID, 1, 1);
        lenient().when(gameSessionStore.lockAndGetSession(SESSION_ID)).thenReturn(session);
        lenient().when(roundRepository.findBySessionOrderByRoundNumberAsc(session)).thenReturn(List.of());
    }

    @Test
    void completingASessionStoresResultsPublishesEventsAndMovesTheGroupOn() {
        SessionResultsDTO returned = service.completeSession(SESSION_ID);

        assertThat(returned.groupId()).isEqualTo(GROUP_ID);
        assertThat(session.getStatus()).isEqualTo(SessionStatus.COMPLETED);
        verify(resultsStore).store(eq(GROUP_ID), org.mockito.ArgumentMatchers.same(returned),
                eq(java.util.Set.of(FIRST_USER_ID, SECOND_USER_ID)));
        verify(groupSessionStateService).recordGameSessionEnded(GROUP_ID);
        verify(gameSessionRepository).delete(session);
        List<Object> events = capturedEvents();
        GameCompleted completed = events.stream()
                .filter(GameCompleted.class::isInstance)
                .map(GameCompleted.class::cast)
                .findFirst()
                .orElseThrow();
        assertThat(completed.endingReason()).isEqualTo(GameHistoryService.TARGET_REACHED);
        SessionBroadcastEvent ended = events.stream()
                .filter(SessionBroadcastEvent.class::isInstance)
                .map(SessionBroadcastEvent.class::cast)
                .findFirst()
                .orElseThrow();
        assertThat(ended.type()).isEqualTo(SessionEventType.SESSION_ENDED);
        assertThat(ended.payload()).isSameAs(returned);
    }

    @Test
    void abandoningASessionPublishesInterruptedHistoryAndEndsTheSession() {
        service.abandonSession(SESSION_ID);

        assertThat(session.getStatus()).isEqualTo(SessionStatus.ABANDONED);
        verify(groupSessionStateService).recordGameSessionEnded(GROUP_ID);
        verify(gameSessionRepository).delete(session);
        List<Object> events = capturedEvents();
        GameCompleted completed = events.stream()
                .filter(GameCompleted.class::isInstance)
                .map(GameCompleted.class::cast)
                .findFirst()
                .orElseThrow();
        assertThat(completed.endingReason()).isEqualTo(GameHistoryService.INTERRUPTED);
        SessionBroadcastEvent ended = events.stream()
                .filter(SessionBroadcastEvent.class::isInstance)
                .map(SessionBroadcastEvent.class::cast)
                .findFirst()
                .orElseThrow();
        assertThat(ended.type()).isEqualTo(SessionEventType.SESSION_ENDED);
        assertThat(ended.payload()).isNull();
    }

    @Test
    void autoAbandonOnlyActsWhenTheZeroConnectedMarkStillMatches() {
        Instant scheduled = Instant.now().minus(RoundTiming.AUTO_ABANDON_DELAY);
        session.setZeroConnectedSince(scheduled.plusSeconds(1));
        when(gameSessionRepository.findById(SESSION_ID)).thenReturn(Optional.of(session));

        service.checkAutoAbandonEffect(SESSION_ID, scheduled);

        assertThat(session.getStatus()).isEqualTo(SessionStatus.IN_PROGRESS);
        verify(eventPublisher, never()).publishEvent(any(Object.class));

        session.setZeroConnectedSince(scheduled);
        service.checkAutoAbandonEffect(SESSION_ID, scheduled);

        assertThat(session.getStatus()).isEqualTo(SessionStatus.ABANDONED);
    }

    @Test
    void tooFewActivePlayersEndsTheSessionAndAwardsACompletedGameWhenSomeoneWon() {
        firstPlayer.setTimeline(List.of());
        secondPlayer.setStatus(PlayerStatus.LEFT);
        session.setStatus(SessionStatus.IN_PROGRESS);

        assertThat(service.endSessionWhenTooFewPlayersRemain(session)).isTrue();
        assertThat(session.getStatus()).isEqualTo(SessionStatus.ABANDONED);
    }

    @Test
    void tooFewActivePlayersCompletesTheSessionWhenAnActivePlayerHasWon() {
        secondPlayer.setStatus(PlayerStatus.LEFT);
        session.setStatus(SessionStatus.IN_PROGRESS);

        assertThat(service.endSessionWhenTooFewPlayersRemain(session)).isTrue();
        assertThat(session.getStatus()).isEqualTo(SessionStatus.COMPLETED);
    }

    @Test
    void recoveryMarksRemainingPlayersDisconnectedAndStartsTheAutoAbandonClock() {
        secondPlayer.setStatus(PlayerStatus.LEFT);
        Round round = new Round();
        round.setId(ROUND_ID);
        round.setSession(session);
        round.setStatus(RoundStatus.AWAITING_PLACEMENT);
        round.setPlacementEndsAt(null);
        when(gameSessionStore.getCurrentRound(session)).thenReturn(round);

        Instant before = Instant.now();
        service.recoverSession(SESSION_ID);

        assertThat(firstPlayer.isConnected()).isFalse();
        assertThat(firstPlayer.getDisconnectedAt()).isNotNull();
        assertThat(secondPlayer.getDisconnectedAt()).isNull();
        assertThat(session.getZeroConnectedSince()).isNotNull();
        assertThat(round.getPlacementEndsAt()).isCloseTo(before.plus(RoundTiming.PLACEMENT_WINDOW),
                within(2, ChronoUnit.SECONDS));
        verify(playerRepository).save(firstPlayer);
        verify(roundRepository).save(round);
    }

    @Test
    void recoverySkipsASessionThatFailsAndContinuesWithTheOthers() {
        GameSession failingSession = new GameSession();
        failingSession.setId(20L);
        when(gameSessionRepository.findByStatus(SessionStatus.IN_PROGRESS))
                .thenReturn(List.of(failingSession, session));
        when(gameSessionStore.lockAndGetSession(20L)).thenThrow(new IllegalStateException("locked"));

        service.recoverInProgressSessions();

        verify(gameSessionStore).lockAndGetSession(20L);
        verify(gameSessionStore).lockAndGetSession(SESSION_ID);
        verify(playerRepository).save(firstPlayer);
    }

    private List<Object> capturedEvents() {
        ArgumentCaptor<Object> events = ArgumentCaptor.forClass(Object.class);
        verify(eventPublisher, org.mockito.Mockito.atLeastOnce()).publishEvent(events.capture());
        return events.getAllValues();
    }

    private GameSession session() {
        GameSession gameSession = new GameSession();
        gameSession.setId(SESSION_ID);
        gameSession.setGroupId(GROUP_ID);
        gameSession.setStatus(SessionStatus.IN_PROGRESS);
        gameSession.setWinConditionCardCount(WIN_CONDITION_CARD_COUNT);
        return gameSession;
    }

    private Player player(GameSession gameSession, long playerId, long userId, int turnOrder, int cardCount) {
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
        for (int cardNumber = 0; cardNumber < cardCount; cardNumber++) {
            Song song = new Song();
            song.setReleaseYear(1990 + cardNumber);
            player.addCard(PlayerCard.of(song));
        }
        gameSession.addPlayer(player);
        return player;
    }
}
