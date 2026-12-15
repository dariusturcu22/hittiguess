package org.dariusturcu.backend.scheduling;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.StaticListableBeanFactory;

import java.util.Map;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

class WakeListenersTest {

    @Test
    void aSongChangeWakesTheEmbeddingJob() {
        SongEmbeddingScheduler embeddingScheduler = mock(SongEmbeddingScheduler.class);
        StaticListableBeanFactory beans = new StaticListableBeanFactory(Map.of("embedding", embeddingScheduler));
        SongChangeWakeListener listener = new SongChangeWakeListener(beans.getBeanProvider(SongEmbeddingScheduler.class));

        listener.songChanged(new Object());

        verify(embeddingScheduler).wake();
    }

    @Test
    void aSongChangeWithoutAnEmbeddingJobBeanDoesNothing() {
        SongChangeWakeListener listener = new SongChangeWakeListener(
                new StaticListableBeanFactory().getBeanProvider(SongEmbeddingScheduler.class));

        listener.songChanged(new Object());
    }

    @Test
    void aGroupWriteWakesBothGroupSweeps() {
        GroupExpirySweeper expirySweeper = mock(GroupExpirySweeper.class);
        VoicePresenceSweeper voiceSweeper = mock(VoicePresenceSweeper.class);
        StaticListableBeanFactory beans = new StaticListableBeanFactory(Map.of("expiry", expirySweeper, "voice", voiceSweeper));
        GroupActivityWakeListener listener = new GroupActivityWakeListener(
                beans.getBeanProvider(GroupExpirySweeper.class), beans.getBeanProvider(VoicePresenceSweeper.class));

        listener.groupActivity(new Object());

        verify(expirySweeper).wakeWithinActiveInterval();
        verify(voiceSweeper).wakeWithinActiveInterval();
    }

    @Test
    void aGameWriteWakesTheDeadlineDispatcher() {
        DeadlineDispatcher deadlineDispatcher = mock(DeadlineDispatcher.class);
        StaticListableBeanFactory beans = new StaticListableBeanFactory(Map.of("dispatcher", deadlineDispatcher));
        GameActivityWakeListener listener = new GameActivityWakeListener(beans.getBeanProvider(DeadlineDispatcher.class));

        listener.gameStateChanged(new Object());

        verify(deadlineDispatcher).wake();
    }

    @Test
    void aGameWriteWithoutADispatcherBeanDoesNothing() {
        GameActivityWakeListener listener = new GameActivityWakeListener(
                new StaticListableBeanFactory().getBeanProvider(DeadlineDispatcher.class));

        listener.gameStateChanged(new Object());
    }
}
