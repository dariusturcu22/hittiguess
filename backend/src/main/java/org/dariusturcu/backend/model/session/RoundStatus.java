package org.dariusturcu.backend.model.session;

// A round's lifecycle, driven by GameSessionService and, for the timed steps, by the
// DeadlineDispatcher reading the stored deadlines.
public enum RoundStatus {
    AWAITING_PLACEMENT,
    COUNTDOWN,
    BETTING,
    REVEALED,
    SCORED
}
