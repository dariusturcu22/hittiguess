package org.dariusturcu.backend.service;

import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.model.group.DjMode;
import org.dariusturcu.backend.model.session.Bet;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.PlaceCardRequest;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.PlayerCard;
import org.dariusturcu.backend.model.session.PlayerStatus;
import org.dariusturcu.backend.model.session.Round;
import org.dariusturcu.backend.model.session.RoundStatus;
import org.dariusturcu.backend.model.session.RoundTiming;
import org.dariusturcu.backend.model.session.SongSkipReason;
import org.dariusturcu.backend.model.session.SessionStatus;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.BetRepository;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.dariusturcu.backend.repository.PlayerRepository;
import org.dariusturcu.backend.repository.RoundRepository;
import org.dariusturcu.backend.repository.SongRepository;
import org.dariusturcu.backend.research.ScoredTurn;
import org.dariusturcu.backend.websocket.SessionEventType;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.AccessDeniedException;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class GameSessionRoundEngineTest {

    private static final long SESSION_ID = 1L;
    private static final long ROUND_ID = 2L;
    private static final long SONG_ID = 3L;
    private static final long ACTIVE_PLAYER_ID = 4L;
    private static final long ACTIVE_USER_ID = 14L;
    private static final long DJ_PLAYER_ID = 5L;
    private static final long DJ_USER_ID = 15L;
    private static final long NEXT_SONG_ID = 7L;
    private static final long BETTOR_PLAYER_ID = 6L;
    private static final int ANCHOR_YEAR = 1990;
    private static final int SONG_YEAR = 2000;

    @Mock
    private GameSessionRepository gameSessionRepository;
    @Mock
    private PlayerRepository playerRepository;
    @Mock
    private RoundRepository roundRepository;
    @Mock
    private BetRepository betRepository;
    @Mock
    private SongRepository songRepository;
    @Mock
    private GameSessionStore gameSessionStore;
    @Mock
    private SessionAudioPauseService sessionAudioPauseService;
    @Mock
    private SessionLifecycleService sessionLifecycleService;
    @Mock
    private ApplicationEventPublisher eventPublisher;

    @Mock
    private SessionGuessService sessionGuessService;
    @Mock
    private SongReportService songReportService;

    private GameSessionRoundEngine engine;
    private GameSession session;
    private Player activePlayer;
    private Player djPlayer;
    private Song song;

    @BeforeEach
    void setUp() {
        engine = new GameSessionRoundEngine(gameSessionRepository, playerRepository, roundRepository,
                betRepository, songRepository, gameSessionStore, sessionAudioPauseService,
                sessionLifecycleService, sessionGuessService, songReportService, eventPublisher);
        session = new GameSession();
        session.setId(SESSION_ID);
        session.setGroupId(10L);
        session.setStatus(SessionStatus.IN_PROGRESS);
        session.setDjMode(DjMode.ROTATING);
        session.setWinConditionCardCount(5);
        session.setCurrentRoundNumber(0);
        session.setCurrentGameRoundNumber(1);
        activePlayer = player(session, ACTIVE_PLAYER_ID, ACTIVE_USER_ID, 0, ANCHOR_YEAR);
        djPlayer = player(session, DJ_PLAYER_ID, 15L, 1, 1995);
        song = song(SONG_ID, SONG_YEAR);
        lenient().when(roundRepository.save(any(Round.class))).thenAnswer(invocation -> invocation.getArgument(0));
        lenient().when(playerRepository.save(any(Player.class))).thenAnswer(invocation -> invocation.getArgument(0));
        lenient().when(betRepository.findByRoundId(anyLong())).thenReturn(List.of());
    }

    @Test
    void createRoundPopsTheNextQueuedSongAndAnnouncesTheFirstRound() {
        session.setNextQueuePosition(0);
        when(gameSessionRepository.findQueuedSongId(SESSION_ID, 0)).thenReturn(Optional.of(SONG_ID));
        when(songRepository.findById(SONG_ID)).thenReturn(Optional.of(song));

        Instant before = Instant.now();
        engine.createRound(session, activePlayer, djPlayer);

        ArgumentCaptor<Round> savedRound = ArgumentCaptor.forClass(Round.class);
        verify(roundRepository).save(savedRound.capture());
        Round round = savedRound.getValue();
        assertThat(round.getRoundNumber()).isEqualTo(1);
        assertThat(round.getGameRoundNumber()).isEqualTo(1);
        assertThat(round.getSession()).isSameAs(session);
        assertThat(round.getActivePlayer()).isSameAs(activePlayer);
        assertThat(round.getDjPlayer()).isSameAs(djPlayer);
        assertThat(round.getSong()).isSameAs(song);
        assertThat(round.getStatus()).isEqualTo(RoundStatus.AWAITING_PLACEMENT);
        assertThat(round.getPlacementEndsAt()).isCloseTo(before.plus(RoundTiming.PLACEMENT_WINDOW),
                within(5, ChronoUnit.SECONDS));
        assertThat(session.getCurrentRoundNumber()).isEqualTo(1);
        assertThat(session.getNextQueuePosition()).isEqualTo(1);
        verify(gameSessionRepository).save(session);
        verify(gameSessionStore).publishRoundEvent(SessionEventType.ROUND_STARTED, session, round);
        verify(gameSessionStore, never()).publishRoundEvent(SessionEventType.NEXT_ROUND, session, round);
    }

    @Test
    void createRoundAnnouncesNextRoundAfterTheFirst() {
        session.setCurrentRoundNumber(1);
        session.setNextQueuePosition(1);
        when(gameSessionRepository.findQueuedSongId(SESSION_ID, 1)).thenReturn(Optional.of(SONG_ID));
        when(songRepository.findById(SONG_ID)).thenReturn(Optional.of(song));

        engine.createRound(session, activePlayer, djPlayer);

        verify(gameSessionStore).publishRoundEvent(org.mockito.ArgumentMatchers.eq(SessionEventType.NEXT_ROUND),
                org.mockito.ArgumentMatchers.eq(session), any(Round.class));
    }

    @Test
    void createRoundRefusesAnExhaustedQueue() {
        session.setNextQueuePosition(0);
        when(gameSessionRepository.findQueuedSongId(SESSION_ID, 0)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> engine.createRound(session, activePlayer, djPlayer))
                .isInstanceOf(ConflictException.class);
        verify(roundRepository, never()).save(any(Round.class));
    }

    @Test
    void lockInPlacementMarksTheRoundCorrectAndStartsTheCountdown() {
        Round round = awaitingRound();
        when(gameSessionStore.lockAndGetSession(SESSION_ID)).thenReturn(session);
        when(gameSessionStore.findPlayerByUserId(session, ACTIVE_USER_ID)).thenReturn(activePlayer);
        when(gameSessionStore.requireCurrentRound(session)).thenReturn(round);

        engine.lockInPlacement(SESSION_ID, ACTIVE_USER_ID, new PlaceCardRequest(1));

        assertThat(round.getStatus()).isEqualTo(RoundStatus.COUNTDOWN);
        assertThat(round.getPlacedPosition()).isEqualTo(1);
        assertThat(round.getPlacementCorrect()).isTrue();
        assertThat(round.getLockedInAt()).isNotNull();
        verify(gameSessionStore).publishRoundEvent(SessionEventType.GUESS_LOCKED, session, round);
    }

    @Test
    void lockInPlacementRefusesANonActivePlayerAPausedSessionAndASecondLockIn() {
        Round round = awaitingRound();
        when(gameSessionStore.lockAndGetSession(SESSION_ID)).thenReturn(session);
        when(gameSessionStore.findPlayerByUserId(session, ACTIVE_USER_ID)).thenReturn(activePlayer);
        when(gameSessionStore.findPlayerByUserId(session, 99L)).thenReturn(djPlayer);
        when(gameSessionStore.requireCurrentRound(session)).thenReturn(round);

        assertThatThrownBy(() -> engine.lockInPlacement(SESSION_ID, 99L, new PlaceCardRequest(0)))
                .isInstanceOf(AccessDeniedException.class);

        doThrow(new ConflictException("The game is paused until the DJ's audio share works again"))
                .when(sessionAudioPauseService).requireNotPaused(session);
        assertThatThrownBy(() -> engine.lockInPlacement(SESSION_ID, ACTIVE_USER_ID, new PlaceCardRequest(0)))
                .isInstanceOf(ConflictException.class);

        round.setStatus(RoundStatus.COUNTDOWN);
        assertThatThrownBy(() -> engine.lockInPlacement(SESSION_ID, ACTIVE_USER_ID, new PlaceCardRequest(0)))
                .isInstanceOf(ConflictException.class);
        assertThat(round.getPlacedPosition()).isNull();
    }

    @Test
    void scoringACorrectPlacementAddsTheSongAndFinishesTheRound() {
        Round round = awaitingRound();
        round.setStatus(RoundStatus.COUNTDOWN);
        round.setPlacedPosition(1);
        round.setPlacementCorrect(true);
        when(gameSessionStore.getRound(ROUND_ID)).thenReturn(round);

        engine.scoreRoundEffect(ROUND_ID);

        assertThat(round.getStatus()).isEqualTo(RoundStatus.SCORED);
        assertThat(round.getScoredAt()).isNotNull();
        assertThat(round.getTimelineCardCount()).isEqualTo(1);
        assertThat(activePlayer.getTimeline()).hasSize(2);
        assertThat(activePlayer.getTimeline().getLast().getReleaseYear()).isEqualTo(SONG_YEAR);
        verify(gameSessionStore).publishRoundEvent(SessionEventType.ROUND_SCORED, session, round);
        verify(eventPublisher).publishEvent(any(ScoredTurn.class));
        verify(sessionLifecycleService).endSessionWhenTooFewPlayersRemain(session);
    }

    @Test
    void scoringAWrongPlacementAwardsTheEarliestCorrectBet() {
        Round round = awaitingRound();
        round.setStatus(RoundStatus.COUNTDOWN);
        round.setPlacedPosition(1);
        round.setPlacementCorrect(false);
        Player bettor = player(session, BETTOR_PLAYER_ID, 16L, 2, 1995);
        Song earlySong = song(SONG_ID + 1, 1985);
        round.setSong(earlySong);
        Bet earliestCorrectBet = bet(round, bettor, 0, Instant.now().minusSeconds(20));
        Bet laterCorrectBet = bet(round, bettor, 0, Instant.now().minusSeconds(10));
        when(gameSessionStore.getRound(ROUND_ID)).thenReturn(round);
        when(betRepository.findByRoundId(ROUND_ID)).thenReturn(List.of(earliestCorrectBet, laterCorrectBet));

        engine.scoreRoundEffect(ROUND_ID);

        assertThat(earliestCorrectBet.isWon()).isTrue();
        assertThat(laterCorrectBet.isWon()).isFalse();
        assertThat(bettor.getTimeline()).hasSize(2);
        assertThat(bettor.getTimeline().getFirst().getReleaseYear()).isEqualTo(1985);
        assertThat(activePlayer.getTimeline()).hasSize(1);
        assertThat(round.getValidInsertionSlotCount()).isEqualTo(1);
        verify(playerRepository).save(bettor);
    }

    @Test
    void turnTimeoutSkipsOnlyTheMatchingDisconnectedActivePlayersTurn() {
        Instant disconnectedAt = Instant.now().minus(RoundTiming.ACTIVE_PLAYER_TURN_TIMEOUT);
        activePlayer.setDisconnectedAt(disconnectedAt);
        Round round = awaitingRound();
        round.setPlacedPosition(1);
        round.setPlacementCorrect(true);
        when(playerRepository.findById(ACTIVE_PLAYER_ID)).thenReturn(Optional.of(activePlayer));
        when(gameSessionStore.getCurrentRound(session)).thenReturn(round);
        when(gameSessionStore.getRound(ROUND_ID)).thenReturn(round);

        engine.turnTimeoutEffect(ACTIVE_PLAYER_ID, disconnectedAt.minusSeconds(1));
        assertThat(round.getStatus()).isEqualTo(RoundStatus.AWAITING_PLACEMENT);

        engine.turnTimeoutEffect(ACTIVE_PLAYER_ID, disconnectedAt);

        assertThat(round.getStatus()).isEqualTo(RoundStatus.SCORED);
        assertThat(round.getPlacementCorrect()).isFalse();
        assertThat(round.getPlacedPosition()).isNull();
    }

    @Test
    void startBettingWindowEffectOpensBettingOrRevealsWhenNoTokensRemain() {
        Instant lockedAt = Instant.now().minusSeconds(5);
        Round round = awaitingRound();
        round.setStatus(RoundStatus.COUNTDOWN);
        round.setLockedInAt(lockedAt);
        Player bettor = player(session, BETTOR_PLAYER_ID, 16L, 2, 1995);
        bettor.setTokenCount(1);
        when(roundRepository.findById(ROUND_ID)).thenReturn(Optional.of(round));

        engine.startBettingWindowEffect(ROUND_ID, lockedAt.minusSeconds(1));
        assertThat(round.getStatus()).isEqualTo(RoundStatus.COUNTDOWN);

        engine.startBettingWindowEffect(ROUND_ID, lockedAt);

        assertThat(round.getStatus()).isEqualTo(RoundStatus.BETTING);
        assertThat(round.getBettingWindowEndsAt()).isNotNull();
        verify(gameSessionStore).publishRoundEvent(SessionEventType.BETTING_OPENED, session, round);

        bettor.setTokenCount(0);
        round.setStatus(RoundStatus.COUNTDOWN);
        when(gameSessionStore.getRound(ROUND_ID)).thenReturn(round);

        engine.startBettingWindowEffect(ROUND_ID);

        assertThat(round.getStatus()).isEqualTo(RoundStatus.SCORED);
        verify(gameSessionStore).publishRoundEvent(SessionEventType.REVEAL_TRIGGERED, session, round);
    }

    @Test
    void placeBetValidatesEligibilityDeductsTokenAndClosesWhenNoBettorsRemain() {
        long bettorUserId = 16L;
        Player bettor = player(session, BETTOR_PLAYER_ID, bettorUserId, 2, 1995);
        bettor.setTokenCount(1);
        Round round = awaitingRound();
        round.setStatus(RoundStatus.BETTING);
        round.setPlacedPosition(1);
        when(gameSessionStore.lockAndGetSession(SESSION_ID)).thenReturn(session);
        when(gameSessionStore.findPlayerByUserId(session, bettorUserId)).thenReturn(bettor);
        when(gameSessionStore.findPlayerByUserId(session, ACTIVE_USER_ID)).thenReturn(activePlayer);
        when(gameSessionStore.requireCurrentRound(session)).thenReturn(round);
        when(roundRepository.findById(ROUND_ID)).thenReturn(Optional.of(round));
        when(gameSessionStore.getRound(ROUND_ID)).thenReturn(round);
        when(betRepository.findPlayerIdsByRoundId(ROUND_ID))
                .thenReturn(java.util.Set.of())
                .thenReturn(java.util.Set.of())
                .thenReturn(java.util.Set.of())
                .thenReturn(java.util.Set.of(BETTOR_PLAYER_ID));

        assertThatThrownBy(() -> engine.placeBet(SESSION_ID, ACTIVE_USER_ID, 0))
                .isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> engine.placeBet(SESSION_ID, bettorUserId, 1))
                .isInstanceOf(IllegalArgumentException.class);

        assertThat(engine.placeBet(SESSION_ID, bettorUserId, 0)).isTrue();
        verify(playerRepository).deductToken(BETTOR_PLAYER_ID);
        verify(gameSessionStore).publishRoundEvent(SessionEventType.BET_PLACED, session, round);
        assertThat(round.getStatus()).isEqualTo(RoundStatus.SCORED);
    }

    @Test
    void skipBettingRecordsVotesAndClosesOnceEveryTokenHolderSkipped() {
        long firstBettorUserId = 16L;
        long secondBettorUserId = 17L;
        Player firstBettor = player(session, BETTOR_PLAYER_ID, firstBettorUserId, 2, 1995);
        Player secondBettor = player(session, BETTOR_PLAYER_ID + 1, secondBettorUserId, 3, 1996);
        firstBettor.setTokenCount(1);
        secondBettor.setTokenCount(1);
        Round round = awaitingRound();
        round.setStatus(RoundStatus.BETTING);
        when(gameSessionStore.lockAndGetSession(SESSION_ID)).thenReturn(session);
        when(gameSessionStore.findPlayerByUserId(session, firstBettorUserId)).thenReturn(firstBettor);
        when(gameSessionStore.findPlayerByUserId(session, secondBettorUserId)).thenReturn(secondBettor);
        when(gameSessionStore.requireCurrentRound(session)).thenReturn(round);
        when(roundRepository.findById(ROUND_ID)).thenReturn(Optional.of(round));
        when(gameSessionStore.getRound(ROUND_ID)).thenReturn(round);

        engine.skipBetting(SESSION_ID, firstBettorUserId);
        assertThat(round.getStatus()).isEqualTo(RoundStatus.BETTING);
        verify(gameSessionStore).publishRoundEvent(SessionEventType.BETTING_SKIP_VOTED, session, round);

        engine.skipBetting(SESSION_ID, secondBettorUserId);
        assertThat(round.getStatus()).isEqualTo(RoundStatus.SCORED);
        verify(gameSessionStore).publishRoundEvent(SessionEventType.REVEAL_TRIGGERED, session, round);
    }

    @Test
    void revealEffectChecksScheduledDeadlineAndAdvancesIntoScoring() {
        Instant windowEndsAt = Instant.now().minusSeconds(1);
        Round round = awaitingRound();
        round.setStatus(RoundStatus.BETTING);
        round.setBettingWindowEndsAt(windowEndsAt);
        when(roundRepository.findById(ROUND_ID)).thenReturn(Optional.of(round));
        when(gameSessionStore.getRound(ROUND_ID)).thenReturn(round);

        engine.revealEffect(ROUND_ID, windowEndsAt.plusSeconds(1));
        assertThat(round.getStatus()).isEqualTo(RoundStatus.BETTING);

        engine.revealEffect(ROUND_ID, windowEndsAt);
        assertThat(round.getRevealedAt()).isNotNull();
        assertThat(round.getStatus()).isEqualTo(RoundStatus.SCORED);
    }

    @Test
    void advanceRoundEffectRespectsScoredDeadlineAndCreatesTheNextTurn() {
        Instant scoredAt = Instant.now().minusSeconds(2);
        Round round = awaitingRound();
        round.setStatus(RoundStatus.SCORED);
        round.setScoredAt(scoredAt);
        session.setCurrentRoundNumber(1);
        when(roundRepository.findById(ROUND_ID)).thenReturn(Optional.of(round));
        when(roundRepository.findTopBySessionOrderByRoundNumberDesc(session)).thenReturn(Optional.of(round));
        when(roundRepository.findBySessionOrderByRoundNumberAsc(session)).thenReturn(List.of(round));
        session.setNextQueuePosition(0);
        when(gameSessionRepository.findQueuedSongId(SESSION_ID, 0)).thenReturn(Optional.of(SONG_ID + 10));
        when(songRepository.findById(SONG_ID + 10)).thenReturn(Optional.of(song(SONG_ID + 10, 2005)));

        engine.advanceRoundEffect(ROUND_ID, scoredAt.plusSeconds(1));
        verify(songRepository, never()).findById(SONG_ID + 10);

        engine.advanceRoundEffect(ROUND_ID, scoredAt);
        assertThat(session.getCurrentRoundNumber()).isEqualTo(2);
        verify(gameSessionStore).publishRoundEvent(org.mockito.ArgumentMatchers.eq(SessionEventType.NEXT_ROUND),
                org.mockito.ArgumentMatchers.eq(session), any(Round.class));
    }

    @Test
    void placementTimeoutEffectOnlyScoresExpiredAwaitingRounds() {
        Round round = awaitingRound();
        when(roundRepository.findById(ROUND_ID)).thenReturn(Optional.of(round));
        when(gameSessionStore.getRound(ROUND_ID)).thenReturn(round);

        engine.placementTimeoutEffect(ROUND_ID);
        assertThat(round.getStatus()).isEqualTo(RoundStatus.AWAITING_PLACEMENT);

        round.setPlacementEndsAt(GameSessionTime.now().minusSeconds(1));
        engine.placementTimeoutEffect(ROUND_ID);

        assertThat(round.getStatus()).isEqualTo(RoundStatus.SCORED);
        assertThat(round.getPlacementCorrect()).isFalse();
        assertThat(round.getPlacedPosition()).isNull();
    }

    @Test
    void skipSongReplacesTheRoundForTheSameTurnWithTheNextUnusedSong() {
        Round round = skippableRound(RoundStatus.AWAITING_PLACEMENT);
        Song nextSong = song(NEXT_SONG_ID, SONG_YEAR);
        stubNextSong(nextSong);

        Instant before = Instant.now();
        engine.skipSong(SESSION_ID, DJ_USER_ID, SongSkipReason.BROKEN_LINK);

        ArgumentCaptor<Round> replacement = ArgumentCaptor.forClass(Round.class);
        verify(roundRepository).save(replacement.capture());
        verify(roundRepository).delete(round);
        verify(songReportService).reportSkippedSong(djPlayer.getUser(), song, SongSkipReason.BROKEN_LINK);
        verify(sessionGuessService).revertGuessRewards(round);
        assertThat(replacement.getValue()).isNotSameAs(round);
        assertThat(replacement.getValue().getSong()).isSameAs(nextSong);
        assertThat(replacement.getValue().getRoundNumber()).isEqualTo(round.getRoundNumber());
        assertThat(replacement.getValue().getGameRoundNumber()).isEqualTo(round.getGameRoundNumber());
        assertThat(replacement.getValue().getActivePlayer()).isSameAs(activePlayer);
        assertThat(replacement.getValue().getDjPlayer()).isSameAs(djPlayer);
        assertThat(replacement.getValue().getStatus()).isEqualTo(RoundStatus.AWAITING_PLACEMENT);
        assertThat(replacement.getValue().getPlacedPosition()).isNull();
        assertThat(replacement.getValue().getLockedInAt()).isNull();
        assertThat(replacement.getValue().getPlacementEndsAt())
                .isCloseTo(before.plus(RoundTiming.PLACEMENT_WINDOW), within(5, ChronoUnit.SECONDS));
        assertThat(session.getSkipsUsed()).isEqualTo(1);
        assertThat(session.getSongQueue()).isEmpty();
        verify(gameSessionStore).publishRoundEvent(SessionEventType.SONG_SKIPPED, session, replacement.getValue());
    }

    @Test
    void skipSongDuringBettingReturnsEveryBetToken() {
        Round round = skippableRound(RoundStatus.BETTING);
        Player bettor = player(session, BETTOR_PLAYER_ID, 16L, 2, 1980);
        bettor.setTokenCount(1);
        when(betRepository.findByRoundId(ROUND_ID)).thenReturn(List.of(bet(round, bettor, 0, Instant.now())));
        stubNextSong(song(NEXT_SONG_ID, SONG_YEAR));

        engine.skipSong(SESSION_ID, DJ_USER_ID, SongSkipReason.NOT_SUITABLE);

        assertThat(bettor.getTokenCount()).isEqualTo(2);
    }

    @Test
    void skipSongEndsTheGameWhenNoUnusedSongRemains() {
        Round round = skippableRound(RoundStatus.COUNTDOWN);
        session.setSongQueue(new ArrayList<>());
        session.setNextQueuePosition(null);

        engine.skipSong(SESSION_ID, DJ_USER_ID, SongSkipReason.SONG_WAS_LEAKED);

        verify(roundRepository).delete(round);
        verify(roundRepository, never()).save(any(Round.class));
        verify(sessionLifecycleService).completeSession(SESSION_ID);
        assertThat(session.getSkipsUsed()).isEqualTo(1);
    }

    @Test
    void skipSongRefusesEveryoneButTheRoundDj() {
        skippableRound(RoundStatus.AWAITING_PLACEMENT);
        when(gameSessionStore.findPlayerByUserId(session, ACTIVE_USER_ID)).thenReturn(activePlayer);

        assertThatThrownBy(() -> engine.skipSong(SESSION_ID, ACTIVE_USER_ID, SongSkipReason.BROKEN_LINK))
                .isInstanceOf(AccessDeniedException.class);

        assertSkipChangedNothing();
    }

    @ParameterizedTest
    @EnumSource(value = RoundStatus.class, names = {"REVEALED", "SCORED"})
    void skipSongRefusesARevealedRound(RoundStatus status) {
        skippableRound(status);

        assertThatThrownBy(() -> engine.skipSong(SESSION_ID, DJ_USER_ID, SongSkipReason.BROKEN_LINK))
                .isInstanceOf(ConflictException.class).hasMessageContaining("revealed");

        assertSkipChangedNothing();
    }

    @Test
    void skipSongRefusesWhenTheActivePlayerHasLeft() {
        Round round = skippableRound(RoundStatus.BETTING);
        round.getActivePlayer().setStatus(PlayerStatus.LEFT);

        assertThatThrownBy(() -> engine.skipSong(SESSION_ID, DJ_USER_ID, SongSkipReason.BROKEN_LINK))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("active player has left");

        assertSkipChangedNothing();
    }

    @Test
    void skipSongRefusesAPausedGameAMissingReasonAndASpentCap() {
        skippableRound(RoundStatus.AWAITING_PLACEMENT);
        assertThatThrownBy(() -> engine.skipSong(SESSION_ID, DJ_USER_ID, null))
                .isInstanceOf(IllegalArgumentException.class);

        doThrow(new ConflictException("paused")).when(sessionAudioPauseService).requireNotPaused(session);
        assertThatThrownBy(() -> engine.skipSong(SESSION_ID, DJ_USER_ID, SongSkipReason.BROKEN_LINK))
                .isInstanceOf(ConflictException.class).hasMessage("paused");
        assertSkipChangedNothing();

        doNothing().when(sessionAudioPauseService).requireNotPaused(session);
        session.setSkipsUsed(GameSession.MAX_SKIPS_PER_GAME);
        assertThatThrownBy(() -> engine.skipSong(SESSION_ID, DJ_USER_ID, SongSkipReason.BROKEN_LINK))
                .isInstanceOf(ConflictException.class).hasMessage("No skips left in this game");
        verify(roundRepository, never()).delete(any(Round.class));
    }

    private void assertSkipChangedNothing() {
        assertThat(session.getSkipsUsed()).isZero();
        verify(roundRepository, never()).delete(any(Round.class));
        verify(songReportService, never()).reportSkippedSong(any(), any(), any());
    }

    private Round skippableRound(RoundStatus status) {
        Round round = awaitingRound();
        round.setStatus(status);
        round.setRoundNumber(3);
        round.setGameRoundNumber(2);
        session.setCurrentRoundNumber(3);
        lenient().when(gameSessionStore.lockAndGetSession(SESSION_ID)).thenReturn(session);
        lenient().when(gameSessionStore.findPlayerByUserId(session, DJ_USER_ID)).thenReturn(djPlayer);
        lenient().when(gameSessionStore.requireCurrentRound(session)).thenReturn(round);
        return round;
    }

    private void stubNextSong(Song nextSong) {
        session.setSongQueue(new ArrayList<>(List.of(nextSong.getId())));
        session.setNextQueuePosition(null);
        when(songRepository.findById(nextSong.getId())).thenReturn(Optional.of(nextSong));
    }

    private Round awaitingRound() {
        Round round = new Round();
        round.setId(ROUND_ID);
        round.setSession(session);
        round.setRoundNumber(1);
        round.setGameRoundNumber(1);
        round.setActivePlayer(activePlayer);
        round.setDjPlayer(djPlayer);
        round.setSong(song);
        round.setStatus(RoundStatus.AWAITING_PLACEMENT);
        round.setPlacementEndsAt(GameSessionTime.now().plus(RoundTiming.PLACEMENT_WINDOW));
        return round;
    }

    private Bet bet(Round round, Player player, int position, Instant placedAt) {
        Bet bet = new Bet();
        bet.setRound(round);
        bet.setPlayer(player);
        bet.setPosition(position);
        bet.setPlacedAt(placedAt);
        return bet;
    }

    private Player player(GameSession gameSession, long playerId, long userId, int turnOrder, int anchorYear) {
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
        player.setTimeline(new ArrayList<>());
        player.addCard(PlayerCard.of(song(anchorYear - 1000, anchorYear)));
        gameSession.addPlayer(player);
        return player;
    }

    private Song song(long id, int year) {
        Song createdSong = new Song();
        createdSong.setId(id);
        createdSong.setTitle("Song " + id);
        createdSong.setReleaseYear(year);
        return createdSong;
    }
}
