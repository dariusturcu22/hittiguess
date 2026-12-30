package org.dariusturcu.backend.analytics;

import org.dariusturcu.backend.history.GameCompleted;
import org.dariusturcu.backend.history.GameHistoryService;
import org.junit.jupiter.api.Test;
import org.springframework.core.task.SyncTaskExecutor;
import org.springframework.core.task.TaskRejectedException;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

class UsageEventListenerTest {

    private final AnalyticsEventRecorder recorder = mock(AnalyticsEventRecorder.class);
    private final UsageEventListener listener = new UsageEventListener(recorder, new SyncTaskExecutor());

    @Test
    void eventsAreStoredWithoutNamingAnybody() {
        listener.happened(UsageEvent.of(AnalyticsEventType.LOGIN));
        listener.signInFailed(new SignInFailed());

        verify(recorder).recordEvent(AnalyticsEventType.LOGIN, Map.of());
        verify(recorder).recordEvent(AnalyticsEventType.FAILED_LOGIN_ATTEMPT, Map.of());
    }

    @Test
    void anEndedGameTellsIfItWasInterrupted() {
        listener.gameEnded(new GameCompleted(null, null, GameHistoryService.INTERRUPTED));
        listener.gameEnded(new GameCompleted(null, null, GameHistoryService.TARGET_REACHED));

        verify(recorder).recordEvent(AnalyticsEventType.GAME_SESSION_ENDED, Map.of(UsageEventListener.INTERRUPTED_DETAIL, true));
        verify(recorder).recordEvent(AnalyticsEventType.GAME_SESSION_ENDED, Map.of(UsageEventListener.INTERRUPTED_DETAIL, false));
    }

    @Test
    void aFailingOrFullStoreNeverFailsTheGameOrTheSignIn() {
        doThrow(new IllegalStateException("unreachable")).when(recorder).recordEvent(any(), any());
        assertThatCode(() -> listener.happened(UsageEvent.of(AnalyticsEventType.LOGIN))).doesNotThrowAnyException();

        UsageEventListener fullListener = new UsageEventListener(recorder, task -> {
            throw new TaskRejectedException("full");
        });
        assertThatCode(() -> fullListener.happened(UsageEvent.of(AnalyticsEventType.LOGIN))).doesNotThrowAnyException();
    }
}
