package org.dariusturcu.backend.service;

import org.dariusturcu.backend.model.session.PlacementPreviewDTO;
import org.dariusturcu.backend.model.session.PlacementPreviewPhase;
import org.dariusturcu.backend.model.session.PlacementPreviewRequest;
import org.dariusturcu.backend.ratelimit.RateLimiterRegistry;
import org.dariusturcu.backend.websocket.SessionBroadcastEvent;
import org.dariusturcu.backend.websocket.SessionEventType;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Duration;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class PlacementPreviewServiceTest {

    private static final long SESSION_ID = 1L;
    private static final long ROUND_ID = 2L;
    private static final long ACTIVE_USER_ID = 3L;
    private static final long OTHER_USER_ID = 4L;
    private static final long ACTIVE_PLAYER_ID = 5L;
    private static final int TIMELINE_SIZE = 3;

    @Mock
    private GameSessionQueryService gameSessionQueryService;
    @Mock
    private PlacementPreviewGate placementPreviewGate;
    @Mock
    private org.springframework.context.ApplicationEventPublisher eventPublisher;

    private PlacementPreviewService service;
    private PlacementPreviewGate.Entry entry;

    @BeforeEach
    void setUp() {
        service = new PlacementPreviewService(gameSessionQueryService, placementPreviewGate, eventPublisher);
        entry = new PlacementPreviewGate.Entry(ROUND_ID, ACTIVE_USER_ID, ACTIVE_PLAYER_ID, TIMELINE_SIZE);
    }

    @Test
    void anActivePlayerPreviewIsClampedAndBroadcastWithDefaultPhase() {
        when(placementPreviewGate.getOrLoad(eq(SESSION_ID), any())).thenReturn(Optional.of(entry));

        service.previewPlacement(SESSION_ID, ACTIVE_USER_ID,
                new PlacementPreviewRequest(1, 1.5, -3.0, null));

        SessionBroadcastEvent event = publishedEvent();
        assertThat(event.type()).isEqualTo(SessionEventType.PLACEMENT_PREVIEW);
        assertThat(event.sessionId()).isEqualTo(SESSION_ID);
        assertThat(event.payload()).isEqualTo(new PlacementPreviewDTO(ROUND_ID, ACTIVE_PLAYER_ID, 1,
                1.0, -2.0, PlacementPreviewPhase.IDLE));
    }

    @Test
    void anOutOfRangePositionAndANonActiveSenderAreRefused() {
        when(placementPreviewGate.getOrLoad(eq(SESSION_ID), any())).thenReturn(Optional.of(entry));

        assertThatThrownBy(() -> service.previewPlacement(SESSION_ID, ACTIVE_USER_ID,
                new PlacementPreviewRequest(TIMELINE_SIZE + 1, 0.5, 0.5, PlacementPreviewPhase.DRAGGING)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.previewPlacement(SESSION_ID, OTHER_USER_ID,
                new PlacementPreviewRequest(0, 0.5, 0.5, PlacementPreviewPhase.IDLE)))
                .isInstanceOf(AccessDeniedException.class);
        verify(eventPublisher, never()).publishEvent(any(Object.class));
    }

    @Test
    void aPreviewOutsideAnAwaitingPlacementRoundIsDropped() {
        when(placementPreviewGate.getOrLoad(eq(SESSION_ID), any())).thenReturn(Optional.empty());

        service.previewPlacement(SESSION_ID, ACTIVE_USER_ID,
                new PlacementPreviewRequest(0, 0.5, 0.5, PlacementPreviewPhase.IDLE));

        verify(placementPreviewGate).getOrLoad(eq(SESSION_ID), any());
        verify(eventPublisher, never()).publishEvent(any(Object.class));
    }

    @Test
    void previewsAboveTheRateLimitAreDropped() {
        ReflectionTestUtils.setField(service, "placementPreviewRateLimiter",
                new RateLimiterRegistry(1, Duration.ofSeconds(1)));
        when(placementPreviewGate.getOrLoad(eq(SESSION_ID), any())).thenReturn(Optional.of(entry));

        service.previewPlacement(SESSION_ID, ACTIVE_USER_ID,
                new PlacementPreviewRequest(0, 0.5, 0.5, PlacementPreviewPhase.IDLE));
        service.previewPlacement(SESSION_ID, ACTIVE_USER_ID,
                new PlacementPreviewRequest(0, 0.5, 0.5, PlacementPreviewPhase.IDLE));

        verify(eventPublisher, times(1)).publishEvent(any(Object.class));
    }

    private SessionBroadcastEvent publishedEvent() {
        ArgumentCaptor<Object> event = ArgumentCaptor.forClass(Object.class);
        verify(eventPublisher).publishEvent(event.capture());
        return (SessionBroadcastEvent) event.getValue();
    }
}
