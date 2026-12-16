package org.dariusturcu.backend.service;

import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.model.group.AudioCheckStatus;
import org.dariusturcu.backend.model.group.GroupDetailDTO;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.GenerateDifficultySetRequest;
import org.dariusturcu.backend.model.session.GeneratedSongPreviewDTO;
import org.dariusturcu.backend.model.session.GuessStateDTO;
import org.dariusturcu.backend.model.session.PlaceCardRequest;
import org.dariusturcu.backend.model.session.PlacementPreviewRequest;
import org.dariusturcu.backend.model.session.Round;
import org.dariusturcu.backend.model.session.RoundLinkOutDTO;
import org.dariusturcu.backend.model.session.SessionResultsDTO;
import org.dariusturcu.backend.model.session.StartCustomSessionRequest;
import org.dariusturcu.backend.model.session.StartSessionWithSongsRequest;
import org.dariusturcu.backend.model.session.TitleArtistGuessRequest;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.function.BooleanSupplier;

@Service
@RequiredArgsConstructor
public class GameSessionService {

    private final SessionStartService sessionStartService;
    private final GameSessionRoundEngine gameSessionRoundEngine;
    private final SessionPresenceService sessionPresenceService;
    private final SessionAudioPauseService sessionAudioPauseService;
    private final SessionGuessService sessionGuessService;
    private final GameSessionQueryService gameSessionQueryService;
    private final PlacementPreviewService placementPreviewService;
    private final SessionLifecycleService sessionLifecycleService;

    public GameSession startSession(Long groupId) {
        return sessionStartService.startSession(groupId);
    }

    public GroupDetailDTO beginAudioCheck(Long groupId) {
        return sessionStartService.beginAudioCheck(groupId);
    }

    public List<GeneratedSongPreviewDTO> generateDifficultySet(Long groupId, GenerateDifficultySetRequest request) {
        return sessionStartService.generateDifficultySet(groupId, request);
    }

    public GroupDetailDTO startSessionWithSongs(Long groupId, StartSessionWithSongsRequest request) {
        return sessionStartService.startSessionWithSongs(groupId, request);
    }

    public GroupDetailDTO startCustomSession(Long groupId, StartCustomSessionRequest request) {
        return sessionStartService.startCustomSession(groupId, request);
    }

    public SessionResultsDTO completeSession(Long sessionId) {
        return sessionLifecycleService.completeSession(sessionId);
    }

    public void abandonSession(Long sessionId) {
        sessionLifecycleService.abandonSession(sessionId);
    }

    public void checkAutoAbandonEffect(Long sessionId, Instant scheduledZeroConnectedSince) {
        sessionLifecycleService.checkAutoAbandonEffect(sessionId, scheduledZeroConnectedSince);
    }

    public void previewPlacement(Long sessionId, Long userId, PlacementPreviewRequest request) {
        placementPreviewService.previewPlacement(sessionId, userId, request);
    }

    public Optional<PlacementPreviewGate.Entry> loadPlacementPreviewEntry(Long sessionId) {
        return gameSessionQueryService.loadPlacementPreviewEntry(sessionId);
    }

    public void lockInPlacement(Long sessionId, Long userId, PlaceCardRequest request) {
        gameSessionRoundEngine.lockInPlacement(sessionId, userId, request);
    }

    public void startBettingWindowEffect(Long roundId, Instant scheduledLockedInAt) {
        gameSessionRoundEngine.startBettingWindowEffect(roundId, scheduledLockedInAt);
    }

    public void startBettingWindowEffect(Long roundId) {
        gameSessionRoundEngine.startBettingWindowEffect(roundId);
    }

    public boolean placeBet(Long sessionId, Long userId, int position) {
        return gameSessionRoundEngine.placeBet(sessionId, userId, position);
    }

    public void skipBetting(Long sessionId, Long userId) {
        gameSessionRoundEngine.skipBetting(sessionId, userId);
    }

    public RoundLinkOutDTO getCurrentRoundLinkOut(Long sessionId, Long userId) {
        return gameSessionQueryService.getCurrentRoundLinkOut(sessionId, userId);
    }

    public void revealEffect(Long roundId, Instant scheduledBettingWindowEndsAt) {
        gameSessionRoundEngine.revealEffect(roundId, scheduledBettingWindowEndsAt);
    }

    public void revealEffect(Long roundId) {
        gameSessionRoundEngine.revealEffect(roundId);
    }

    public void scoreRoundEffect(Long roundId) {
        gameSessionRoundEngine.scoreRoundEffect(roundId);
    }

    public void advanceRoundEffect(Long roundId, Instant scheduledScoredAt) {
        gameSessionRoundEngine.advanceRoundEffect(roundId, scheduledScoredAt);
    }

    public void advanceRoundEffect(Long roundId) {
        gameSessionRoundEngine.advanceRoundEffect(roundId);
    }

    public void submitTitleArtistGuess(Long sessionId, Long userId, TitleArtistGuessRequest request) {
        sessionGuessService.submitTitleArtistGuess(sessionId, userId, request);
    }

    public GuessStateDTO getGuessState(Long sessionId, Long userId) {
        return sessionGuessService.getGuessState(sessionId, userId);
    }

    public void disconnectPlayer(Long sessionId, Long userId) {
        sessionPresenceService.disconnectPlayer(sessionId, userId);
    }

    public void disconnectPlayer(Long sessionId, Long userId, BooleanSupplier hasOpenSocket) {
        sessionPresenceService.disconnectPlayer(sessionId, userId, hasOpenSocket);
    }

    public void reconnectPlayer(Long sessionId, Long userId) {
        sessionPresenceService.reconnectPlayer(sessionId, userId);
    }

    public void reconnectPlayer(Long sessionId, Long userId, BooleanSupplier hasOpenSocket) {
        sessionPresenceService.reconnectPlayer(sessionId, userId, hasOpenSocket);
    }

    public void leaveGame(Long sessionId, Long userId) {
        sessionPresenceService.leaveGame(sessionId, userId);
    }

    public void leavePlayer(Long sessionId, Long userId) {
        sessionPresenceService.leavePlayer(sessionId, userId);
    }

    public void reportPlayerAudioStatus(Long sessionId, Long userId, AudioCheckStatus status) {
        sessionAudioPauseService.reportPlayerAudioStatus(sessionId, userId, status);
    }

    public void reportPlayerAudioStatus(Long sessionId, Long userId, AudioCheckStatus status, String captureId) {
        sessionAudioPauseService.reportPlayerAudioStatus(sessionId, userId, status, captureId);
    }

    public void placementTimeoutEffect(Long roundId) {
        gameSessionRoundEngine.placementTimeoutEffect(roundId);
    }

    public void turnTimeoutEffect(Long playerId, Instant disconnectedAt) {
        gameSessionRoundEngine.turnTimeoutEffect(playerId, disconnectedAt);
    }

    public void turnTimeoutEffect(Long playerId) {
        gameSessionRoundEngine.turnTimeoutEffect(playerId);
    }

    public void djDisconnectTimeoutEffect(Long playerId, Instant disconnectedAt) {
        sessionAudioPauseService.djDisconnectTimeoutEffect(playerId, disconnectedAt);
    }

    public void djDisconnectTimeoutEffect(Long playerId) {
        sessionAudioPauseService.djDisconnectTimeoutEffect(playerId);
    }

    public void recoverInProgressSessions() {
        sessionLifecycleService.recoverInProgressSessions();
    }

    public void recoverSession(Long sessionId) {
        sessionLifecycleService.recoverSession(sessionId);
    }

    public GameSession getSession(Long sessionId) {
        return gameSessionQueryService.getSession(sessionId);
    }

    public GameSession getActiveSessionForGroup(Long groupId) {
        return gameSessionQueryService.getActiveSessionForGroup(groupId);
    }

    public Round getCurrentRoundOrNull(GameSession session) {
        return gameSessionQueryService.getCurrentRoundOrNull(session);
    }
}
