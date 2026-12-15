package org.dariusturcu.backend.scheduling;

import jakarta.persistence.PostPersist;
import jakarta.persistence.PostUpdate;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;

/** Wakes the embedding job after a song or its artists change, because database triggers may have queued work. */
@Component
public class SongChangeWakeListener {

    private final ObjectProvider<SongEmbeddingScheduler> embeddingScheduler;

    public SongChangeWakeListener(ObjectProvider<SongEmbeddingScheduler> embeddingScheduler) {
        this.embeddingScheduler = embeddingScheduler;
    }

    @PostPersist
    @PostUpdate
    void songChanged(Object changedEntity) {
        AfterCommit.run(() -> embeddingScheduler.ifAvailable(SongEmbeddingScheduler::wake));
    }
}
