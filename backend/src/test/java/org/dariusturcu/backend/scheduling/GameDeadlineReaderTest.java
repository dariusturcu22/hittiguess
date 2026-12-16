package org.dariusturcu.backend.scheduling;

import org.dariusturcu.backend.model.group.AudioCheckStatus;
import org.dariusturcu.backend.model.group.DjMode;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.PlayerStatus;
import org.dariusturcu.backend.model.session.RoundStatus;
import org.dariusturcu.backend.model.session.RoundTiming;
import org.dariusturcu.backend.model.session.SessionStatus;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.dariusturcu.backend.repository.PlayerRepository;
import org.dariusturcu.backend.repository.RoundRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class GameDeadlineReaderTest {
    private static final Instant ROUND_STARTED_AT = Instant.parse("2030-01-01T10:00:00Z");
    private static final Instant PLACEMENT_ENDS_AT = ROUND_STARTED_AT.plus(RoundTiming.PLACEMENT_WINDOW);
    private static final Long ROUND_ID = 10L;
    private static final Long ACTIVE_PLAYER_ID = 1L;
    private static final Long DJ_PLAYER_ID = 2L;
    private static final Long SESSION_ID = 5L;

    private RoundRepository roundRepository;
    private GameSessionRepository gameSessionRepository;
    private PlayerRepository playerRepository;
    private GameDeadlineReader reader;

    @BeforeEach
    void setUp() {
        roundRepository = mock(RoundRepository.class);
        gameSessionRepository = mock(GameSessionRepository.class);
        playerRepository = mock(PlayerRepository.class);
        reader = new GameDeadlineReader(roundRepository, gameSessionRepository, playerRepository);
        when(roundRepository.findCurrentRoundDeadlines(SessionStatus.IN_PROGRESS)).thenReturn(List.of());
        when(gameSessionRepository.findZeroConnectedSessions(SessionStatus.IN_PROGRESS)).thenReturn(List.of());
        when(playerRepository.findDisconnectedPlayersWithAudioShare(any(), any(), any())).thenReturn(List.of());
    }

    private static CurrentRoundDeadlines awaitingPlacement(Instant activePlayerDisconnectedAt, PlayerStatus activeStatus) {
        return new CurrentRoundDeadlines(ROUND_ID, RoundStatus.AWAITING_PLACEMENT, PLACEMENT_ENDS_AT, null, null, null,
                ACTIVE_PLAYER_ID, activeStatus, activePlayerDisconnectedAt);
    }

    private static CurrentRoundDeadlines roundIn(RoundStatus status, Instant lockedInAt, Instant bettingWindowEndsAt,
            Instant scoredAt) {
        return new CurrentRoundDeadlines(ROUND_ID, status, PLACEMENT_ENDS_AT, lockedInAt, bettingWindowEndsAt, scoredAt,
                ACTIVE_PLAYER_ID, PlayerStatus.ACTIVE, null);
    }

    private void currentRound(CurrentRoundDeadlines round) {
        when(roundRepository.findCurrentRoundDeadlines(SessionStatus.IN_PROGRESS)).thenReturn(List.of(round));
    }

    @Test
    void aSessionWithNoRunningGameHasNothingPending() {
        assertThat(reader.pendingTransitions()).isEmpty();
    }

    @Test
    void anAwaitingRoundIsDueAtItsStoredPlacementDeadline() {
        currentRound(awaitingPlacement(null, PlayerStatus.ACTIVE));

        assertThat(reader.pendingTransitions()).containsExactly(
                new PendingTransition(TransitionKind.PLACEMENT_TIMEOUT, ROUND_ID, PLACEMENT_ENDS_AT, PLACEMENT_ENDS_AT));
    }

    @Test
    void anAwaitingRoundWithoutAStoredDeadlineHasNothingPending() {
        currentRound(new CurrentRoundDeadlines(ROUND_ID, RoundStatus.AWAITING_PLACEMENT, null, null, null, null,
                ACTIVE_PLAYER_ID, PlayerStatus.ACTIVE, null));

        assertThat(reader.pendingTransitions()).isEmpty();
    }

    @Test
    void anActivePlayerWhoDisconnectedDuringTheTurnTimesOutAfterTheTurnTimeout() {
        Instant disconnectedAt = ROUND_STARTED_AT.plusSeconds(20);
        currentRound(awaitingPlacement(disconnectedAt, PlayerStatus.ACTIVE));

        assertThat(reader.pendingTransitions()).contains(new PendingTransition(TransitionKind.TURN_TIMEOUT,
                ACTIVE_PLAYER_ID, disconnectedAt, disconnectedAt.plus(RoundTiming.ACTIVE_PLAYER_TURN_TIMEOUT)));
    }

    @Test
    void anActivePlayerWhoWasAlreadyAwayWhenTheTurnStartedTimesOutNinetySecondsIntoTheTurn() {
        Instant disconnectedAt = ROUND_STARTED_AT.minusSeconds(1);
        currentRound(awaitingPlacement(disconnectedAt, PlayerStatus.ACTIVE));

        assertThat(reader.pendingTransitions()).contains(new PendingTransition(TransitionKind.TURN_TIMEOUT,
                ACTIVE_PLAYER_ID, disconnectedAt, ROUND_STARTED_AT.plus(RoundTiming.ACTIVE_PLAYER_TURN_TIMEOUT)));
    }

    @Test
    void anActivePlayerWhoLeftHasNoTurnTimeout() {
        currentRound(awaitingPlacement(ROUND_STARTED_AT.plusSeconds(20), PlayerStatus.LEFT));

        assertThat(reader.pendingTransitions()).extracting(PendingTransition::kind)
                .containsExactly(TransitionKind.PLACEMENT_TIMEOUT);
    }

    @Test
    void aCountdownIsDueOneCountdownAfterTheLockIn() {
        Instant lockedInAt = ROUND_STARTED_AT.plusSeconds(30);
        currentRound(roundIn(RoundStatus.COUNTDOWN, lockedInAt, null, null));

        assertThat(reader.pendingTransitions()).containsExactly(new PendingTransition(TransitionKind.COUNTDOWN_END,
                ROUND_ID, lockedInAt, lockedInAt.plus(RoundTiming.LOCK_IN_COUNTDOWN)));
    }

    @Test
    void anOpenBettingWindowIsDueAtItsStoredEnd() {
        Instant windowEndsAt = ROUND_STARTED_AT.plusSeconds(60);
        currentRound(roundIn(RoundStatus.BETTING, null, windowEndsAt, null));

        assertThat(reader.pendingTransitions()).containsExactly(
                new PendingTransition(TransitionKind.BETTING_END, ROUND_ID, windowEndsAt, windowEndsAt));
    }

    @Test
    void aRevealedRoundIsDueAtOnce() {
        currentRound(roundIn(RoundStatus.REVEALED, null, null, null));

        assertThat(reader.pendingTransitions()).containsExactly(
                new PendingTransition(TransitionKind.REVEAL, ROUND_ID, null, Instant.EPOCH));
    }

    @Test
    void aScoredRoundAdvancesAfterTheRevealHold() {
        Instant scoredAt = ROUND_STARTED_AT.plusSeconds(90);
        currentRound(roundIn(RoundStatus.SCORED, null, null, scoredAt));

        assertThat(reader.pendingTransitions()).containsExactly(new PendingTransition(TransitionKind.REVEAL_HOLD_END,
                ROUND_ID, scoredAt, scoredAt.plus(RoundTiming.REVEAL_HOLD)));
    }

    @Test
    void aPhaseWithoutItsStoredStampHasNothingPending() {
        currentRound(roundIn(RoundStatus.COUNTDOWN, null, null, null));

        assertThat(reader.pendingTransitions()).isEmpty();
    }

    @Test
    void aSessionWithEveryPlayerAwayAbandonsTenMinutesAfterTheLastDrop() {
        Instant droppedAt = ROUND_STARTED_AT.plusSeconds(5);
        when(gameSessionRepository.findZeroConnectedSessions(SessionStatus.IN_PROGRESS))
                .thenReturn(List.of(new ZeroConnectedSession(SESSION_ID, droppedAt)));

        assertThat(reader.pendingTransitions()).containsExactly(new PendingTransition(TransitionKind.AUTO_ABANDON,
                SESSION_ID, droppedAt, droppedAt.plus(RoundTiming.AUTO_ABANDON_DELAY)));
    }

    private GameSession sessionWithPlayers(DjMode djMode) {
        GameSession session = new GameSession();
        session.setId(SESSION_ID);
        session.setStatus(SessionStatus.IN_PROGRESS);
        session.setDjMode(djMode);
        return session;
    }

    private Player playerOf(GameSession session, Long id, int turnOrder, AudioCheckStatus audioStatus) {
        Player player = new Player();
        player.setId(id);
        player.setStatus(PlayerStatus.ACTIVE);
        player.setCanDj(true);
        player.setTurnOrder(turnOrder);
        player.setAudioStatus(audioStatus);
        session.addPlayer(player);
        return player;
    }

    @Test
    void aDisconnectedRequiredSharerIsDueAfterTheDjGracePeriod() {
        GameSession session = sessionWithPlayers(DjMode.ROTATING);
        playerOf(session, ACTIVE_PLAYER_ID, 0, AudioCheckStatus.OK);
        Player dj = playerOf(session, DJ_PLAYER_ID, 1, AudioCheckStatus.OK);
        Instant disconnectedAt = ROUND_STARTED_AT.plusSeconds(40);
        dj.setDisconnectedAt(disconnectedAt);
        when(playerRepository.findDisconnectedPlayersWithAudioShare(SessionStatus.IN_PROGRESS, PlayerStatus.LEFT,
                AudioCheckStatus.NOT_SHARED)).thenReturn(List.of(dj));

        assertThat(reader.pendingTransitions()).containsExactly(new PendingTransition(
                TransitionKind.DJ_DISCONNECT_GRACE, DJ_PLAYER_ID, disconnectedAt,
                disconnectedAt.plus(RoundTiming.DJ_DISCONNECT_GRACE)));
    }

    @Test
    void aDisconnectedPlayerWhoseShareTheFixedGameDoesNotNeedHasNoGraceTransition() {
        GameSession session = sessionWithPlayers(DjMode.FIXED);
        Player bystander = playerOf(session, ACTIVE_PLAYER_ID, 0, AudioCheckStatus.OK);
        Player fixedDj = playerOf(session, DJ_PLAYER_ID, 1, AudioCheckStatus.OK);
        session.setFixedDjPlayerId(fixedDj.getId());
        bystander.setDisconnectedAt(ROUND_STARTED_AT.plusSeconds(40));
        when(playerRepository.findDisconnectedPlayersWithAudioShare(SessionStatus.IN_PROGRESS, PlayerStatus.LEFT,
                AudioCheckStatus.NOT_SHARED)).thenReturn(List.of(bystander));

        assertThat(reader.pendingTransitions()).isEmpty();
    }

    @Test
    void aReconnectOrAResumeMovesTheDeadlineBecauseTheReaderOnlyTrustsStoredValues() {
        Instant resumedAt = ROUND_STARTED_AT.plusSeconds(300);
        currentRound(new CurrentRoundDeadlines(ROUND_ID, RoundStatus.AWAITING_PLACEMENT,
                resumedAt.plus(RoundTiming.PLACEMENT_WINDOW), null, null, null, ACTIVE_PLAYER_ID, PlayerStatus.ACTIVE,
                resumedAt));

        assertThat(reader.pendingTransitions()).contains(new PendingTransition(TransitionKind.TURN_TIMEOUT,
                ACTIVE_PLAYER_ID, resumedAt, resumedAt.plus(RoundTiming.ACTIVE_PLAYER_TURN_TIMEOUT)));
    }
}
