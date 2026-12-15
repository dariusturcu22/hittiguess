package org.dariusturcu.backend.scheduling;

import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.service.GameSessionService;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

// Wires GameSessionService's restart recovery to application startup, the same thin shape as the
// sweepers. The dispatcher starts only after recovery stored fresh disconnect marks, so its first pass
// reads recovered state.
@Component
@RequiredArgsConstructor
public class GameSessionRecoveryListener {

    private final GameSessionService gameSessionService;
    private final DeadlineDispatcher deadlineDispatcher;

    @EventListener(ApplicationReadyEvent.class)
    public void recoverInProgressSessions() {
        try {
            gameSessionService.recoverInProgressSessions();
        } finally {
            deadlineDispatcher.start();
        }
    }
}
