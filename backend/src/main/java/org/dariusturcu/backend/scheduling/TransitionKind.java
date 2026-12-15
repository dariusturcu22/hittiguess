package org.dariusturcu.backend.scheduling;

/** A timed game transition that the dispatcher runs once its stored deadline passes. */
public enum TransitionKind {
    PLACEMENT_TIMEOUT,
    TURN_TIMEOUT,
    COUNTDOWN_END,
    BETTING_END,
    REVEAL,
    REVEAL_HOLD_END,
    DJ_DISCONNECT_GRACE,
    AUTO_ABANDON
}
