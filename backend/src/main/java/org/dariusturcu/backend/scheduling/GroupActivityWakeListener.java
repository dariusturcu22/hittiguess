package org.dariusturcu.backend.scheduling;

import jakarta.persistence.PostPersist;
import jakarta.persistence.PostUpdate;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;

/** Wakes the group sweeps after a group or member is written, so they only run while a group exists. */
@Component
public class GroupActivityWakeListener {

    private final ObjectProvider<GroupExpirySweeper> expirySweeper;
    private final ObjectProvider<VoicePresenceSweeper> voiceSweeper;

    public GroupActivityWakeListener(ObjectProvider<GroupExpirySweeper> expirySweeper,
            ObjectProvider<VoicePresenceSweeper> voiceSweeper) {
        this.expirySweeper = expirySweeper;
        this.voiceSweeper = voiceSweeper;
    }

    @PostPersist
    @PostUpdate
    void groupActivity(Object changedEntity) {
        AfterCommit.run(() -> {
            expirySweeper.ifAvailable(GroupExpirySweeper::wakeWithinActiveInterval);
            voiceSweeper.ifAvailable(VoicePresenceSweeper::wakeWithinActiveInterval);
        });
    }
}
