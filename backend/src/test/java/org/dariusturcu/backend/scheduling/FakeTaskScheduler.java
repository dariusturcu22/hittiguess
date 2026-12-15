package org.dariusturcu.backend.scheduling;

import org.springframework.scheduling.TaskScheduler;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.atomic.AtomicBoolean;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;

/** Records every one-shot plan of an idle-aware job and runs a plan on demand. A plan is inactive once cancelled or run. */
final class FakeTaskScheduler {

    private static final int TASK_ARGUMENT_INDEX = 0;
    private static final int INSTANT_ARGUMENT_INDEX = 1;

    record Plan(Runnable task, Instant at, AtomicBoolean inactive) {
    }

    private final TaskScheduler scheduler = mock(TaskScheduler.class);
    private final List<Plan> plans = new ArrayList<>();

    FakeTaskScheduler() {
        doAnswer(invocation -> {
            AtomicBoolean inactive = new AtomicBoolean();
            ScheduledFuture<?> future = mock(ScheduledFuture.class);
            doAnswer(cancel -> inactive.getAndSet(true) ? Boolean.FALSE : Boolean.TRUE).when(future).cancel(anyBoolean());
            plans.add(new Plan(
                    invocation.getArgument(TASK_ARGUMENT_INDEX),
                    invocation.getArgument(INSTANT_ARGUMENT_INDEX),
                    inactive));
            return future;
        }).when(scheduler).schedule(any(Runnable.class), any(Instant.class));
    }

    TaskScheduler scheduler() {
        return scheduler;
    }

    int planCount() {
        return plans.size();
    }

    Plan plan(int index) {
        return plans.get(index);
    }

    Plan activePlan() {
        return plans.stream().filter(plan -> !plan.inactive().get()).reduce((first, second) -> second).orElseThrow();
    }

    long activePlanCount() {
        return plans.stream().filter(plan -> !plan.inactive().get()).count();
    }

    void runActivePlan() {
        Plan active = activePlan();
        active.inactive().set(true);
        active.task().run();
    }
}
