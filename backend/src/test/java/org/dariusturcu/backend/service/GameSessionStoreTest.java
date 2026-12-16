package org.dariusturcu.backend.service;

import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.model.mapper.SessionMapper;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.GameSessionDTO;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.Round;
import org.dariusturcu.backend.model.session.RoundDTO;
import org.dariusturcu.backend.websocket.SessionBroadcastEvent;
import org.dariusturcu.backend.websocket.SessionEventType;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.AccessDeniedException;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class GameSessionStoreTest {

    private static final long SESSION_ID = 1L;
    private static final long GROUP_ID = 2L;
    private static final long ROUND_ID = 3L;
    private static final long PLAYER_ID = 4L;
    private static final long USER_ID = 5L;

    @Mock
    private org.dariusturcu.backend.repository.GameSessionRepository gameSessionRepository;
    @Mock
    private org.dariusturcu.backend.repository.PlayerRepository playerRepository;
    @Mock
    private org.dariusturcu.backend.repository.RoundRepository roundRepository;
    @Mock
    private ApplicationEventPublisher eventPublisher;
    @Mock
    private SessionMapper sessionMapper;
    @Mock
    private PlacementPreviewGate placementPreviewGate;

    private GameSessionStore store;

    @BeforeEach
    void setUp() {
        store = new GameSessionStore(gameSessionRepository, playerRepository, roundRepository,
                eventPublisher, sessionMapper, placementPreviewGate);
    }

    @Test
    void lockingALockedLookupLocksTheSessionBeforeReadingIt() {
        GameSession session = new GameSession();
        session.setId(SESSION_ID);
        when(gameSessionRepository.findById(SESSION_ID)).thenReturn(Optional.of(session));

        assertThat(store.lockAndGetSession(SESSION_ID)).isSameAs(session);

        verify(gameSessionRepository).lockById(SESSION_ID);
        verify(gameSessionRepository).findById(SESSION_ID);
    }

    @Test
    void roundAndPlayerLocksFindTheirSessionIdFirst() {
        when(roundRepository.findSessionIdById(ROUND_ID)).thenReturn(Optional.of(SESSION_ID));
        when(playerRepository.findSessionIdById(PLAYER_ID)).thenReturn(Optional.of(SESSION_ID));

        store.lockSessionOfRound(ROUND_ID);
        store.lockSessionOfPlayer(PLAYER_ID);

        verify(gameSessionRepository, org.mockito.Mockito.times(2)).lockById(SESSION_ID);
    }

    @Test
    void missingSessionAndUnknownPlayerAreReported() {
        when(gameSessionRepository.findById(SESSION_ID)).thenReturn(Optional.empty());
        GameSession session = new GameSession();
        session.setPlayers(List.of());

        assertThatThrownBy(() -> store.getSession(SESSION_ID))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> store.findPlayerByUserId(session, USER_ID))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void requireCurrentRoundRefusesASessionWithoutRounds() {
        GameSession session = new GameSession();
        when(roundRepository.findTopBySessionOrderByRoundNumberDesc(session)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> store.requireCurrentRound(session))
                .isInstanceOf(ConflictException.class);
        assertThat(store.getCurrentRound(session)).isNull();
    }

    @Test
    void publishingARoundEventStagesItAndBroadcastsItsSnapshot() {
        GameSession session = new GameSession();
        session.setId(SESSION_ID);
        Round round = new Round();
        round.setId(ROUND_ID);
        round.setSession(session);
        RoundDTO roundDTO = mock(RoundDTO.class);
        GameSessionDTO snapshot = mock(GameSessionDTO.class);
        when(sessionMapper.toRoundDTO(round)).thenReturn(roundDTO);
        when(sessionMapper.toSnapshotDTO(session, roundDTO)).thenReturn(snapshot);

        store.publishRoundEvent(SessionEventType.ROUND_STARTED, session, round);

        verify(placementPreviewGate).stageRound(SESSION_ID, round);
        ArgumentCaptor<SessionBroadcastEvent> event = ArgumentCaptor.forClass(SessionBroadcastEvent.class);
        verify(eventPublisher).publishEvent(event.capture());
        assertThat(event.getValue().type()).isEqualTo(SessionEventType.ROUND_STARTED);
        assertThat(event.getValue().sessionId()).isEqualTo(SESSION_ID);
        assertThat(event.getValue().payload()).isSameAs(roundDTO);
        assertThat(event.getValue().session()).isSameAs(snapshot);
    }

    @Test
    void publishingASessionEventWithoutRoundsUsesTheSessionSnapshot() {
        GameSession session = new GameSession();
        session.setId(SESSION_ID);
        when(roundRepository.findTopBySessionOrderByRoundNumberDesc(session)).thenReturn(Optional.empty());
        GameSessionDTO snapshot = mock(GameSessionDTO.class);
        when(sessionMapper.toSnapshotDTO(session, null)).thenReturn(snapshot);

        store.publishSessionEvent(SessionEventType.SESSION_ENDED, session);

        ArgumentCaptor<SessionBroadcastEvent> event = ArgumentCaptor.forClass(SessionBroadcastEvent.class);
        verify(eventPublisher).publishEvent(event.capture());
        assertThat(event.getValue().type()).isEqualTo(SessionEventType.SESSION_ENDED);
        assertThat(event.getValue().payload()).isNull();
        assertThat(event.getValue().session()).isSameAs(snapshot);
    }

    @Test
    void anActiveSessionLookupUsesTheGroupId() {
        GameSession session = new GameSession();
        when(gameSessionRepository.findByGroupId(GROUP_ID)).thenReturn(Optional.of(session));

        assertThat(store.getActiveSessionForGroup(GROUP_ID)).isSameAs(session);
        verify(gameSessionRepository).findByGroupId(GROUP_ID);
    }
}
