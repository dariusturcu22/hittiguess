package org.dariusturcu.backend.service;

import lombok.extern.slf4j.Slf4j;
import org.dariusturcu.backend.model.session.SessionStatus;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.util.concurrent.atomic.AtomicBoolean;

@Slf4j
@Component
public class GameSessionAdmissionGuard {

    public static final String CAPACITY_EXCEEDED_MESSAGE =
            "Server is at maximum game capacity. Please try again shortly.";

    public static final String DRAINING_MESSAGE =
            "New games are paused while the service updates. Please try again in a few minutes.";

    private final GameSessionRepository gameSessionRepository;
    private final int maxActiveGames;
    private final AtomicBoolean draining;

    public GameSessionAdmissionGuard(
            GameSessionRepository gameSessionRepository,
            @Value("${game.session.max-active-games:50}") int maxActiveGames,
            @Value("${game.admission.draining:false}") boolean draining) {
        this.gameSessionRepository = gameSessionRepository;
        this.maxActiveGames = maxActiveGames;
        this.draining = new AtomicBoolean(draining);
    }

    public void requireAdmissionCapacity() {
        if (draining.get()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, DRAINING_MESSAGE);
        }
        if (maxActiveGames <= 0) {
            return;
        }
        long activeGameCount = gameSessionRepository.countByStatus(SessionStatus.IN_PROGRESS);
        if (activeGameCount >= maxActiveGames) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, CAPACITY_EXCEEDED_MESSAGE);
        }
    }

    public boolean isDraining() {
        return draining.get();
    }

    public void setDraining(boolean newDraining) {
        boolean previousDraining = draining.getAndSet(newDraining);
        if (previousDraining != newDraining) {
            log.info("Game admission draining switched to {}", newDraining);
        }
    }

    public int getMaxActiveGames() {
        return maxActiveGames;
    }
}
