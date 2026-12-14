package org.dariusturcu.backend.scheduling;

import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;

// Schedules round timers over TaskScheduler so service effect methods remain directly testable.
@Component
@RequiredArgsConstructor
public class GameSessionScheduler {

    private final TaskScheduler taskScheduler;

    public void scheduleAfter(Duration delay, Runnable effect) {
        taskScheduler.schedule(effect, Instant.now().plus(delay));
    }

    // A deadline already in the past runs the effect straight away.
    public void scheduleAt(Instant deadline, Runnable effect) {
        taskScheduler.schedule(effect, deadline);
    }
}
