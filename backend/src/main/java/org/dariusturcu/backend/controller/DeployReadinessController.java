package org.dariusturcu.backend.controller;

import io.swagger.v3.oas.annotations.Hidden;
import org.dariusturcu.backend.model.session.SessionStatus;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;

/**
 * Tells the deploy workflow whether a restart would interrupt a game. The answer is public, so it
 * holds no count and no names. A game that everyone left ends by itself after the abandon delay.
 */
@Hidden
@RestController
public class DeployReadinessController {

    public static final String PATH = "/api/deployments/readiness";
    static final Duration CACHE_DURATION = Duration.ofSeconds(10);

    public record DeployReadiness(boolean gamesRunning) {
    }

    private record CachedReadiness(DeployReadiness readiness, Instant expiresAt) {
    }

    private final GameSessionRepository gameSessionRepository;
    private final Clock clock;
    private volatile CachedReadiness cachedReadiness;

    @Autowired
    public DeployReadinessController(GameSessionRepository gameSessionRepository) {
        this(gameSessionRepository, Clock.systemUTC());
    }

    DeployReadinessController(GameSessionRepository gameSessionRepository, Clock clock) {
        this.gameSessionRepository = gameSessionRepository;
        this.clock = clock;
    }

    @GetMapping(PATH)
    public ResponseEntity<DeployReadiness> readiness() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(currentReadiness());
    }

    private DeployReadiness currentReadiness() {
        Instant now = clock.instant();
        CachedReadiness snapshot = cachedReadiness;
        if (snapshot != null && now.isBefore(snapshot.expiresAt())) {
            return snapshot.readiness();
        }
        DeployReadiness readiness = new DeployReadiness(gameSessionRepository.countByStatus(SessionStatus.IN_PROGRESS) > 0);
        cachedReadiness = new CachedReadiness(readiness, now.plus(CACHE_DURATION));
        return readiness;
    }
}
