package org.dariusturcu.backend.pipeline;

import org.dariusturcu.backend.scheduling.AfterCommit;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.Set;
import java.util.concurrent.CopyOnWriteArraySet;

/** In-process hints are delivered after commit; polling recovers missed signals. */
@Component
public class StageWakeUps {

    public interface Listener {
        void wake(PipelineStage stage);

        void wakeAt(PipelineStage stage, Instant dueAt);
    }

    private final Set<Listener> listeners = new CopyOnWriteArraySet<>();

    public void register(Listener stageListener) {
        listeners.add(stageListener);
    }

    public void unregister(Listener stageListener) {
        listeners.remove(stageListener);
    }

    public void wake(PipelineStage stage) {
        AfterCommit.run(() -> listeners.forEach(listener -> listener.wake(stage)));
    }

    public void wakeAt(PipelineStage stage, Instant dueAt) {
        AfterCommit.run(() -> listeners.forEach(listener -> listener.wakeAt(stage, dueAt)));
    }
}
