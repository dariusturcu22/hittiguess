package org.dariusturcu.backend.pipeline;

import org.junit.jupiter.api.Test;

import java.time.Instant;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

class StageWakeUpsTest {

    @Test
    void everyRegisteredListenerReceivesAWakeUp() {
        StageWakeUps wakeUps = new StageWakeUps();
        StageWakeUps.Listener first = mock(StageWakeUps.Listener.class);
        StageWakeUps.Listener second = mock(StageWakeUps.Listener.class);
        wakeUps.register(first);
        wakeUps.register(second);

        wakeUps.wake(PipelineStage.EMBEDDING);

        verify(first).wake(PipelineStage.EMBEDDING);
        verify(second).wake(PipelineStage.EMBEDDING);
    }

    @Test
    void everyRegisteredListenerReceivesATimedWakeUp() {
        StageWakeUps wakeUps = new StageWakeUps();
        StageWakeUps.Listener first = mock(StageWakeUps.Listener.class);
        StageWakeUps.Listener second = mock(StageWakeUps.Listener.class);
        wakeUps.register(first);
        wakeUps.register(second);
        Instant dueAt = Instant.parse("2030-01-01T00:00:00Z");

        wakeUps.wakeAt(PipelineStage.EMBEDDING, dueAt);

        verify(first).wakeAt(PipelineStage.EMBEDDING, dueAt);
        verify(second).wakeAt(PipelineStage.EMBEDDING, dueAt);
    }

    @Test
    void anUnregisteredListenerStaysSilentAndTheOtherKeepsListening() {
        StageWakeUps wakeUps = new StageWakeUps();
        StageWakeUps.Listener removed = mock(StageWakeUps.Listener.class);
        StageWakeUps.Listener kept = mock(StageWakeUps.Listener.class);
        wakeUps.register(removed);
        wakeUps.register(kept);
        wakeUps.unregister(removed);

        wakeUps.wake(PipelineStage.EMBEDDING);

        verifyNoInteractions(removed);
        verify(kept).wake(PipelineStage.EMBEDDING);
    }
}
