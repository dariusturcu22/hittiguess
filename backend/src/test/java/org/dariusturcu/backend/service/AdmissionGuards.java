package org.dariusturcu.backend.service;

import org.dariusturcu.backend.repository.GameSessionRepository;

/** Admission guards for tests that do not exercise the active game limit. */
public final class AdmissionGuards {

    private static final int DISABLED_ACTIVE_GAME_LIMIT = 0;

    private AdmissionGuards() {
    }

    public static GameSessionAdmissionGuard unlimited(GameSessionRepository gameSessionRepository) {
        return new GameSessionAdmissionGuard(gameSessionRepository, DISABLED_ACTIVE_GAME_LIMIT, false);
    }
}
