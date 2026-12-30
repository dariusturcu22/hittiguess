package org.dariusturcu.backend.analytics;

import lombok.extern.slf4j.Slf4j;
import org.dariusturcu.backend.history.GameCompleted;
import org.dariusturcu.backend.history.GameHistoryService;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.event.EventListener;
import org.springframework.core.task.TaskExecutor;
import org.springframework.core.task.TaskRejectedException;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;

import java.util.Map;

/**
 * Writes usage events off the request thread. A slow or unreachable statistics database never delays or
 * fails a sign-in or a game.
 */
@Slf4j
@Component
public class UsageEventListener {

    static final String INTERRUPTED_DETAIL = "interrupted";

    private final AnalyticsEventRecorder recorder;
    private final TaskExecutor usageEventExecutor;

    public UsageEventListener(AnalyticsEventRecorder recorder,
            @Qualifier("usageEventExecutor") TaskExecutor usageEventExecutor) {
        this.recorder = recorder;
        this.usageEventExecutor = usageEventExecutor;
    }

    @TransactionalEventListener(fallbackExecution = true)
    public void happened(UsageEvent event) {
        record(event);
    }

    @TransactionalEventListener(fallbackExecution = true)
    public void gameEnded(GameCompleted completion) {
        boolean isInterrupted = GameHistoryService.INTERRUPTED.equals(completion.endingReason());
        record(new UsageEvent(AnalyticsEventType.GAME_SESSION_ENDED, Map.of(INTERRUPTED_DETAIL, isInterrupted)));
    }

    // The refused sign-in rolls its transaction back, so this event cannot wait for a commit.
    @EventListener
    public void signInFailed(SignInFailed failure) {
        record(UsageEvent.of(AnalyticsEventType.FAILED_LOGIN_ATTEMPT));
    }

    private void record(UsageEvent event) {
        try {
            usageEventExecutor.execute(() -> write(event));
        } catch (TaskRejectedException fullQueue) {
            log.warn("Usage event {} dropped, too many are waiting", event.type());
        }
    }

    private void write(UsageEvent event) {
        try {
            recorder.recordEvent(event.type(), event.details());
        } catch (RuntimeException failure) {
            log.warn("Usage event {} not stored", event.type(), failure);
        }
    }
}
