package org.dariusturcu.backend.service;

import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.model.mapper.SessionMapper;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.Round;
import org.dariusturcu.backend.model.session.RoundDTO;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.dariusturcu.backend.repository.PlayerRepository;
import org.dariusturcu.backend.repository.RoundRepository;
import org.dariusturcu.backend.websocket.SessionBroadcastEvent;
import org.dariusturcu.backend.websocket.SessionEventType;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Component;

// Shared session-row locking, lookups, and broadcast publication. Callers already hold a transaction.
@Component
@RequiredArgsConstructor
public class GameSessionStore {

    private final GameSessionRepository gameSessionRepository;
    private final PlayerRepository playerRepository;
    private final RoundRepository roundRepository;
    private final ApplicationEventPublisher eventPublisher;
    private final SessionMapper sessionMapper;
    private final PlacementPreviewGate placementPreviewGate;

    // Acquires the session row lock before reading state so socket and timer transitions serialize.
    public void lockSession(Long sessionId) {
        gameSessionRepository.lockById(sessionId);
    }

    public GameSession lockAndGetSession(Long sessionId) {
        lockSession(sessionId);
        return getSession(sessionId);
    }

    public void lockSessionOfRound(Long roundId) {
        roundRepository.findSessionIdById(roundId).ifPresent(this::lockSession);
    }

    public void lockSessionOfPlayer(Long playerId) {
        playerRepository.findSessionIdById(playerId).ifPresent(this::lockSession);
    }

    public GameSession getSession(Long sessionId) {
        return gameSessionRepository.findById(sessionId)
                .orElseThrow(() -> new ResourceNotFoundException("Game session {id=" + sessionId + "} not found"));
    }

    public GameSession getActiveSessionForGroup(Long groupId) {
        return gameSessionRepository.findByGroupId(groupId)
                .orElseThrow(() -> new ResourceNotFoundException("No active game session found for group {id=" + groupId + "}"));
    }

    public Round getRound(Long roundId) {
        return roundRepository.findById(roundId)
                .orElseThrow(() -> new ResourceNotFoundException("Round {id=" + roundId + "} not found"));
    }

    public Round getCurrentRound(GameSession session) {
        return roundRepository.findTopBySessionOrderByRoundNumberDesc(session).orElse(null);
    }

    public Round requireCurrentRound(GameSession session) {
        Round round = getCurrentRound(session);
        if (round == null) {
            throw new ConflictException("This session has no active round");
        }
        return round;
    }

    public Player findPlayerByUserId(GameSession session, Long userId) {
        return session.getPlayers().stream()
                .filter(player -> player.getUser().getId().equals(userId))
                .findFirst()
                .orElseThrow(() -> new AccessDeniedException("This user is not a player in this session"));
    }

    public void publishSessionEvent(SessionEventType type, GameSession session) {
        Round round = getCurrentRound(session);
        if (round != null) {
            publishRoundEvent(type, session, round);
            return;
        }
        eventPublisher.publishEvent(new SessionBroadcastEvent(type, session.getId(), null,
                sessionMapper.toSnapshotDTO(session, null)));
    }

    public void publishRoundEvent(SessionEventType type, GameSession session, Round round) {
        placementPreviewGate.stageRound(session.getId(), round);
        RoundDTO roundDTO = sessionMapper.toRoundDTO(round);
        // The round's own session reference stays attached when a bulk update has cleared the persistence context.
        eventPublisher.publishEvent(new SessionBroadcastEvent(type, session.getId(), roundDTO,
                sessionMapper.toSnapshotDTO(round.getSession(), roundDTO)));
    }
}
