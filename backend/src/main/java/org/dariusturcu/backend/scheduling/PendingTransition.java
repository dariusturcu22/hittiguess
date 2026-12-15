package org.dariusturcu.backend.scheduling;

import java.time.Instant;

/**
 * One transition read from stored state. The target is a round, player or session id by kind, and the
 * expected stamp is the stored value the transition must still find when it runs.
 */
public record PendingTransition(TransitionKind kind, Long targetId, Instant expectedStamp, Instant dueAt) {

    public boolean isDue(Instant now) {
        return !dueAt.isAfter(now);
    }
}
