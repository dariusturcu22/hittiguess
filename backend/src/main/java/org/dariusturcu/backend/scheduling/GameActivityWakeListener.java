package org.dariusturcu.backend.scheduling;

import jakarta.persistence.PostPersist;
import jakarta.persistence.PostUpdate;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;

/** Wakes the deadline dispatcher after a round, player or session row commits, because a deadline may have moved. */
@Component
public class GameActivityWakeListener {

    private final ObjectProvider<DeadlineDispatcher> deadlineDispatcher;

    public GameActivityWakeListener(ObjectProvider<DeadlineDispatcher> deadlineDispatcher) {
        this.deadlineDispatcher = deadlineDispatcher;
    }

    @PostPersist
    @PostUpdate
    void gameStateChanged(Object changedEntity) {
        AfterCommit.run(() -> deadlineDispatcher.ifAvailable(DeadlineDispatcher::wake));
    }
}
