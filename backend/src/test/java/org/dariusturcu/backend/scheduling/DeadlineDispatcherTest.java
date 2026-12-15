package org.dariusturcu.backend.scheduling;

import org.dariusturcu.backend.service.GameSessionService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class DeadlineDispatcherTest {
    private static final Duration RETRY_INTERVAL = Duration.ofSeconds(2);
    private static final Duration IDLE_INTERVAL = Duration.ofMinutes(30);
    private static final Instant NEXT_IDLE_BOUNDARY = Instant.parse("2030-01-01T00:30:00Z");
    private static final Long ROUND_ID = 10L;
    private static final Long PLAYER_ID = 20L;
    private static final Long SESSION_ID = 30L;
    private static final Duration COUNTDOWN_LENGTH = Duration.ofSeconds(4);
    private static final Long PLACEMENT_TIMEOUT_TARGET_ID = 1L;
    private static final Long TURN_TIMEOUT_TARGET_ID = 2L;
    private static final Long COUNTDOWN_END_TARGET_ID = 3L;
    private static final Long BETTING_END_TARGET_ID = 4L;
    private static final Long REVEAL_TARGET_ID = 5L;
    private static final Long REVEAL_HOLD_END_TARGET_ID = 6L;
    private static final Long DJ_DISCONNECT_GRACE_TARGET_ID = 7L;
    private static final Long AUTO_ABANDON_TARGET_ID = 8L;

    private GameDeadlineReader deadlineReader;
    private GameSessionService gameSessionService;
    private FakeTaskScheduler taskScheduler;
    private MutableClock clock;

    @BeforeEach
    void setUp() {
        deadlineReader = mock(GameDeadlineReader.class);
        gameSessionService = mock(GameSessionService.class);
        taskScheduler = new FakeTaskScheduler();
        clock = new MutableClock();
        when(deadlineReader.pendingTransitions()).thenReturn(List.of());
    }

    private DeadlineDispatcher dispatcher() {
        return new DeadlineDispatcher(deadlineReader, gameSessionService, taskScheduler.scheduler(), RETRY_INTERVAL,
                IDLE_INTERVAL, clock);
    }

    private PendingTransition dueNow(TransitionKind kind, Long targetId) {
        return new PendingTransition(kind, targetId, clock.instant().minusSeconds(1), clock.instant());
    }

    @Test
    void theDispatcherWaitsForRecoveryBeforeItStarts() {
        assertThat(dispatcher().isAutoStartup()).isFalse();
    }

    @Test
    void withNoRunningGameAPassSleepsUntilTheIdleBoundaryAndRunsNothing() {
        DeadlineDispatcher dispatcher = dispatcher();
        dispatcher.start();
        taskScheduler.runActivePlan();

        verifyNoInteractions(gameSessionService);
        assertThat(taskScheduler.activePlan().at()).isEqualTo(NEXT_IDLE_BOUNDARY);
        assertThat(taskScheduler.activePlanCount()).isOne();
    }

    @Test
    void aTransitionThatFailsOnceRunsAgainAfterTheRetryIntervalUntilItCommits() {
        PendingTransition countdownEnd = dueNow(TransitionKind.COUNTDOWN_END, ROUND_ID);
        AtomicBoolean committed = new AtomicBoolean();
        when(deadlineReader.pendingTransitions())
                .thenAnswer(invocation -> committed.get() ? List.of() : List.of(countdownEnd));
        doThrow(new IllegalStateException("lock timeout"))
                .doAnswer(invocation -> {
                    committed.set(true);
                    return null;
                })
                .when(gameSessionService).startBettingWindowEffect(ROUND_ID, countdownEnd.expectedStamp());
        DeadlineDispatcher dispatcher = dispatcher();
        dispatcher.start();

        taskScheduler.runActivePlan();

        assertThat(committed).isFalse();
        assertThat(taskScheduler.activePlan().at()).isEqualTo(clock.instant().plus(RETRY_INTERVAL));

        clock.advance(RETRY_INTERVAL);
        taskScheduler.runActivePlan();

        assertThat(committed).isTrue();
        verify(gameSessionService, times(2)).startBettingWindowEffect(ROUND_ID, countdownEnd.expectedStamp());
        assertThat(taskScheduler.activePlan().at()).isEqualTo(NEXT_IDLE_BOUNDARY);
    }

    @Test
    void aTransitionThatKeepsFailingKeepsRetryingEveryInterval() {
        PendingTransition reveal = dueNow(TransitionKind.REVEAL, ROUND_ID);
        when(deadlineReader.pendingTransitions()).thenReturn(List.of(reveal));
        doThrow(new IllegalStateException("database down")).when(gameSessionService).revealEffect(ROUND_ID);
        DeadlineDispatcher dispatcher = dispatcher();
        dispatcher.start();

        for (int attempt = 1; attempt <= 3; attempt++) {
            taskScheduler.runActivePlan();
            assertThat(taskScheduler.activePlan().at()).isEqualTo(clock.instant().plus(RETRY_INTERVAL));
            clock.advance(RETRY_INTERVAL);
        }

        verify(gameSessionService, times(3)).revealEffect(ROUND_ID);
    }

    @Test
    void aFailingTransitionDoesNotBlockTheOtherDueTransitions() {
        PendingTransition failing = dueNow(TransitionKind.PLACEMENT_TIMEOUT, ROUND_ID);
        PendingTransition healthy = dueNow(TransitionKind.TURN_TIMEOUT, PLAYER_ID);
        when(deadlineReader.pendingTransitions()).thenReturn(List.of(failing, healthy));
        doThrow(new IllegalStateException("lock timeout")).when(gameSessionService).placementTimeoutEffect(ROUND_ID);
        DeadlineDispatcher dispatcher = dispatcher();
        dispatcher.start();

        taskScheduler.runActivePlan();

        verify(gameSessionService).turnTimeoutEffect(PLAYER_ID, healthy.expectedStamp());
    }

    @Test
    void aTransitionThatFindsStaleStateIsNotRetried() {
        PendingTransition staleAbandon = dueNow(TransitionKind.AUTO_ABANDON, SESSION_ID);
        when(deadlineReader.pendingTransitions()).thenReturn(List.of(staleAbandon));
        DeadlineDispatcher dispatcher = dispatcher();
        dispatcher.start();

        taskScheduler.runActivePlan();

        verify(gameSessionService).checkAutoAbandonEffect(SESSION_ID, staleAbandon.expectedStamp());
        assertThat(taskScheduler.activePlan().at()).isEqualTo(NEXT_IDLE_BOUNDARY);
    }

    @Test
    void aTransitionAheadOfItsDeadlineWaitsUntilTheDeadlineThenRuns() {
        Instant dueAt = clock.instant().plus(COUNTDOWN_LENGTH);
        PendingTransition countdownEnd = new PendingTransition(TransitionKind.COUNTDOWN_END, ROUND_ID,
                clock.instant(), dueAt);
        when(deadlineReader.pendingTransitions()).thenReturn(List.of(countdownEnd));
        DeadlineDispatcher dispatcher = dispatcher();
        dispatcher.start();

        taskScheduler.runActivePlan();

        verifyNoInteractions(gameSessionService);
        assertThat(taskScheduler.activePlan().at()).isEqualTo(dueAt);

        clock.advance(COUNTDOWN_LENGTH);
        taskScheduler.runActivePlan();

        verify(gameSessionService).startBettingWindowEffect(ROUND_ID, countdownEnd.expectedStamp());
    }

    @Test
    void thePassPlansTheEarliestUpcomingDeadlineAmongSeveral() {
        Instant soon = clock.instant().plusSeconds(15);
        Instant later = clock.instant().plusSeconds(90);
        when(deadlineReader.pendingTransitions()).thenReturn(List.of(
                new PendingTransition(TransitionKind.TURN_TIMEOUT, PLAYER_ID, soon, later),
                new PendingTransition(TransitionKind.BETTING_END, ROUND_ID, soon, soon)));
        DeadlineDispatcher dispatcher = dispatcher();
        dispatcher.start();

        taskScheduler.runActivePlan();

        assertThat(taskScheduler.activePlan().at()).isEqualTo(soon);
    }

    @Test
    void dueTransitionsRunInDeadlineOrder() {
        PendingTransition later = new PendingTransition(TransitionKind.PLACEMENT_TIMEOUT, ROUND_ID, null,
                clock.instant().minusSeconds(1));
        PendingTransition earlier = new PendingTransition(TransitionKind.DJ_DISCONNECT_GRACE, PLAYER_ID,
                clock.instant().minusSeconds(60), clock.instant().minusSeconds(50));
        when(deadlineReader.pendingTransitions()).thenReturn(List.of(later, earlier));
        DeadlineDispatcher dispatcher = dispatcher();

        dispatcher.dispatchDueTransitions(clock.instant());

        var order = inOrder(gameSessionService);
        order.verify(gameSessionService).djDisconnectTimeoutEffect(PLAYER_ID, earlier.expectedStamp());
        order.verify(gameSessionService).placementTimeoutEffect(ROUND_ID);
    }

    @Test
    void everyTransitionKindRunsItsMatchingServiceEffect() {
        Instant stamp = clock.instant().minusSeconds(1);
        List<PendingTransition> everyKind = List.of(
                new PendingTransition(TransitionKind.PLACEMENT_TIMEOUT, PLACEMENT_TIMEOUT_TARGET_ID, stamp, stamp),
                new PendingTransition(TransitionKind.TURN_TIMEOUT, TURN_TIMEOUT_TARGET_ID, stamp, stamp),
                new PendingTransition(TransitionKind.COUNTDOWN_END, COUNTDOWN_END_TARGET_ID, stamp, stamp),
                new PendingTransition(TransitionKind.BETTING_END, BETTING_END_TARGET_ID, stamp, stamp),
                new PendingTransition(TransitionKind.REVEAL, REVEAL_TARGET_ID, null, Instant.EPOCH),
                new PendingTransition(TransitionKind.REVEAL_HOLD_END, REVEAL_HOLD_END_TARGET_ID, stamp, stamp),
                new PendingTransition(TransitionKind.DJ_DISCONNECT_GRACE, DJ_DISCONNECT_GRACE_TARGET_ID, stamp, stamp),
                new PendingTransition(TransitionKind.AUTO_ABANDON, AUTO_ABANDON_TARGET_ID, stamp, stamp));
        when(deadlineReader.pendingTransitions()).thenReturn(everyKind);

        dispatcher().dispatchDueTransitions(clock.instant());

        verify(gameSessionService).placementTimeoutEffect(PLACEMENT_TIMEOUT_TARGET_ID);
        verify(gameSessionService).turnTimeoutEffect(TURN_TIMEOUT_TARGET_ID, stamp);
        verify(gameSessionService).startBettingWindowEffect(COUNTDOWN_END_TARGET_ID, stamp);
        verify(gameSessionService).revealEffect(BETTING_END_TARGET_ID, stamp);
        verify(gameSessionService).revealEffect(REVEAL_TARGET_ID);
        verify(gameSessionService).advanceRoundEffect(REVEAL_HOLD_END_TARGET_ID, stamp);
        verify(gameSessionService).djDisconnectTimeoutEffect(DJ_DISCONNECT_GRACE_TARGET_ID, stamp);
        verify(gameSessionService).checkAutoAbandonEffect(AUTO_ABANDON_TARGET_ID, stamp);
    }

    @Test
    void aCommitSignalWakesAnIdleDispatcherAtOnce() {
        DeadlineDispatcher dispatcher = dispatcher();
        dispatcher.start();
        taskScheduler.runActivePlan();
        assertThat(taskScheduler.activePlan().at()).isEqualTo(NEXT_IDLE_BOUNDARY);

        dispatcher.wake();

        assertThat(taskScheduler.activePlan().at()).isEqualTo(clock.instant());
    }

    @Test
    void aCommitDuringAPassTriggersAnotherPassRightAway() {
        PendingTransition countdownEnd = dueNow(TransitionKind.COUNTDOWN_END, ROUND_ID);
        AtomicBoolean committed = new AtomicBoolean();
        when(deadlineReader.pendingTransitions())
                .thenAnswer(invocation -> committed.get() ? List.of() : List.of(countdownEnd));
        AtomicReference<DeadlineDispatcher> running = new AtomicReference<>();
        doAnswer(invocation -> {
            committed.set(true);
            running.get().wake();
            return null;
        }).when(gameSessionService).startBettingWindowEffect(ROUND_ID, countdownEnd.expectedStamp());
        running.set(dispatcher());
        running.get().start();

        taskScheduler.runActivePlan();

        assertThat(taskScheduler.activePlan().at()).isEqualTo(clock.instant());
        verify(gameSessionService, never()).revealEffect(anyLong());
    }
}
