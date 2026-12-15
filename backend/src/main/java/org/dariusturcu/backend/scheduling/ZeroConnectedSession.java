package org.dariusturcu.backend.scheduling;

import java.time.Instant;

/** A running session whose players are all disconnected, with the time the last one dropped. */
public record ZeroConnectedSession(Long sessionId, Instant zeroConnectedSince) {
}
