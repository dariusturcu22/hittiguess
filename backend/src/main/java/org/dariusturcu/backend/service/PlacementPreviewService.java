package org.dariusturcu.backend.service;

import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.model.session.PlacementPreviewDTO;
import org.dariusturcu.backend.model.session.PlacementPreviewPhase;
import org.dariusturcu.backend.model.session.PlacementPreviewRequest;
import org.dariusturcu.backend.ratelimit.RateLimiterRegistry;
import org.dariusturcu.backend.websocket.SessionBroadcastEvent;
import org.dariusturcu.backend.websocket.SessionEventType;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.util.Optional;

// Silently drops previews after lock-in or above the rate limit.
@Component
@RequiredArgsConstructor
public class PlacementPreviewService {

    private static final int MAXIMUM_PLACEMENT_PREVIEWS_PER_SECOND = 30;
    private static final Duration PLACEMENT_PREVIEW_WINDOW = Duration.ofSeconds(1);
    private static final double PREVIEW_HORIZONTAL_MINIMUM = 0.0;
    private static final double PREVIEW_HORIZONTAL_MAXIMUM = 1.0;
    private static final double PREVIEW_VERTICAL_MINIMUM = -2.0;
    private static final double PREVIEW_VERTICAL_MAXIMUM = 2.0;

    private final GameSessionQueryService gameSessionQueryService;
    private final PlacementPreviewGate placementPreviewGate;
    private final ApplicationEventPublisher eventPublisher;

    private final RateLimiterRegistry placementPreviewRateLimiter =
            new RateLimiterRegistry(MAXIMUM_PLACEMENT_PREVIEWS_PER_SECOND, PLACEMENT_PREVIEW_WINDOW);

    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public void previewPlacement(Long sessionId, Long userId, PlacementPreviewRequest request) {
        if (!placementPreviewRateLimiter.tryConsume(sessionId + ":" + userId)) {
            return;
        }
        Optional<PlacementPreviewGate.Entry> gateEntry =
                placementPreviewGate.getOrLoad(sessionId, () -> gameSessionQueryService.loadPlacementPreviewEntry(sessionId));
        if (gateEntry.isEmpty()) {
            return;
        }
        PlacementPreviewGate.Entry entry = gateEntry.get();
        if (!entry.activePlayerUserId().equals(userId)) {
            throw new AccessDeniedException("Only the active player can preview a placement this round");
        }
        if (request.position() != null && (request.position() < 0 || request.position() > entry.activePlayerTimelineSize())) {
            throw new IllegalArgumentException("Placement position is out of range for this player's timeline");
        }
        PlacementPreviewPhase phase = request.phase() == null ? PlacementPreviewPhase.IDLE : request.phase();
        eventPublisher.publishEvent(new SessionBroadcastEvent(SessionEventType.PLACEMENT_PREVIEW, sessionId,
                new PlacementPreviewDTO(entry.roundId(), entry.activePlayerId(), request.position(),
                        clamp(request.x(), PREVIEW_HORIZONTAL_MINIMUM, PREVIEW_HORIZONTAL_MAXIMUM),
                        clamp(request.y(), PREVIEW_VERTICAL_MINIMUM, PREVIEW_VERTICAL_MAXIMUM), phase)));
    }

    private static Double clamp(Double value, double minimum, double maximum) {
        if (value == null) {
            return null;
        }
        return Math.max(minimum, Math.min(maximum, value));
    }
}
