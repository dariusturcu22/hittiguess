package org.dariusturcu.backend.service;

import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.model.group.AudioCheckStatus;
import org.dariusturcu.backend.model.group.AudioCheckStatusRequest;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.PlayerStatus;
import org.dariusturcu.backend.model.session.Round;
import org.dariusturcu.backend.model.session.RoundTiming;
import org.dariusturcu.backend.model.session.SessionStatus;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.dariusturcu.backend.repository.PlayerRepository;
import org.dariusturcu.backend.repository.RoundRepository;
import org.dariusturcu.backend.websocket.SessionEventType;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

@Service
@RequiredArgsConstructor
@Transactional
public class SessionAudioPauseService {

    private static final String PAUSED_MESSAGE = "The game is paused until the DJ's audio share works again";

    private final GameSessionStore gameSessionStore;
    private final GameSessionRepository gameSessionRepository;
    private final RoundRepository roundRepository;
    private final PlayerRepository playerRepository;
    private final PlayModePolicy playModePolicy;

    public boolean isPaused(GameSession session) {
        return session.getPausedAt() != null;
    }

    public void requireNotPaused(GameSession session) {
        if (isPaused(session)) {
            throw new ConflictException(PAUSED_MESSAGE);
        }
    }

    public boolean requiresAudioShare(GameSession session, Player player) {
        return playModePolicy.requiresAudioShare(session, player);
    }

    public void reportPlayerAudioStatus(Long sessionId, Long userId, AudioCheckStatus status) {
        reportPlayerAudioStatus(sessionId, userId, status, null);
    }

    public void reportPlayerAudioStatus(Long sessionId, Long userId, AudioCheckStatus status, String captureId) {
        if (status == AudioCheckStatus.CANNOT_SHARE) {
            throw new IllegalArgumentException("The browser capability report decides whether a player can share audio");
        }
        GameSession session = gameSessionStore.lockAndGetSession(sessionId);
        if (session.getStatus() != SessionStatus.IN_PROGRESS) {
            throw new ConflictException("This session is not running");
        }
        Player player = gameSessionStore.findPlayerByUserId(session, userId);
        if (player.getStatus() == PlayerStatus.LEFT) {
            throw new ConflictException("This player has left the session");
        }
        String normalizedCaptureId = AudioCheckStatusRequest.normalizeCaptureId(captureId);
        String activeCaptureId = player.getAudioCaptureId();
        if (status == AudioCheckStatus.NOT_SHARED && activeCaptureId != null && !activeCaptureId.equals(normalizedCaptureId)) {
            return;
        }
        if (status == AudioCheckStatus.FAILED && player.getAudioStatus() == AudioCheckStatus.OK
                && activeCaptureId != null && !activeCaptureId.equals(normalizedCaptureId)) {
            return;
        }
        if (status == AudioCheckStatus.TESTING && player.getAudioStatus() == AudioCheckStatus.OK
                && activeCaptureId != null && activeCaptureId.equals(normalizedCaptureId)) {
            return;
        }
        if (player.getAudioStatus() == status) {
            if ((status == AudioCheckStatus.OK || status == AudioCheckStatus.TESTING)
                    && normalizedCaptureId != null && !normalizedCaptureId.equals(activeCaptureId)) {
                player.setAudioCaptureId(normalizedCaptureId);
                playerRepository.save(player);
            }
            return;
        }
        player.setAudioStatus(status);
        player.setAudioCaptureId(status == AudioCheckStatus.NOT_SHARED ? null : normalizedCaptureId);
        playerRepository.save(player);
        if (!reevaluateAudioPause(session)) {
            gameSessionStore.publishSessionEvent(SessionEventType.AUDIO_STATUS_CHANGED, session);
        }
    }

    public void djDisconnectTimeoutEffect(Long playerId, Instant disconnectedAt) {
        gameSessionStore.lockSessionOfPlayer(playerId);
        Player player = playerRepository.findById(playerId).orElse(null);
        if (player == null || player.getDisconnectedAt() == null
                || !player.getDisconnectedAt().equals(disconnectedAt)
                || player.getStatus() == PlayerStatus.LEFT) {
            return;
        }

        GameSession session = player.getSession();
        if (session == null || session.getStatus() != SessionStatus.IN_PROGRESS) {
            return;
        }

        if (!playModePolicy.requiresAudioShare(session, player)) {
            return;
        }

        if (player.getAudioStatus() == AudioCheckStatus.NOT_SHARED) {
            return;
        }

        player.setAudioStatus(AudioCheckStatus.NOT_SHARED);
        player.setAudioCaptureId(null);
        playerRepository.save(player);
        if (!reevaluateAudioPause(session)) {
            gameSessionStore.publishSessionEvent(SessionEventType.AUDIO_STATUS_CHANGED, session);
        }
    }

    public void djDisconnectTimeoutEffect(Long playerId) {
        Player player = playerRepository.findById(playerId).orElse(null);
        if (player == null || player.getDisconnectedAt() == null) {
            return;
        }
        djDisconnectTimeoutEffect(playerId, player.getDisconnectedAt());
    }

    public boolean reevaluateAudioPause(GameSession session) {
        if (session.getStatus() != SessionStatus.IN_PROGRESS) {
            return false;
        }
        boolean shouldPause = playModePolicy.pausesForAudio(session);
        if (shouldPause && session.getPausedAt() == null) {
            session.setPausedAt(GameSessionTime.now());
            gameSessionRepository.save(session);
            gameSessionStore.publishSessionEvent(SessionEventType.SESSION_PAUSED, session);
            return true;
        }
        if (!shouldPause && session.getPausedAt() != null) {
            session.setPausedAt(null);
            gameSessionRepository.save(session);
            Round round = gameSessionStore.getCurrentRound(session);
            if (round != null) {
                restartPhaseDeadline(round, GameSessionTime.now());
            }
            gameSessionStore.publishSessionEvent(SessionEventType.SESSION_RESUMED, session);
            return true;
        }
        return false;
    }

    // Stores a full-length deadline for the current phase on resume. A revealed round has no stored deadline
    // because it is due as soon as the session runs.
    private void restartPhaseDeadline(Round round, Instant resumedAt) {
        switch (round.getStatus()) {
            case AWAITING_PLACEMENT -> {
                round.setPlacementEndsAt(resumedAt.plus(RoundTiming.PLACEMENT_WINDOW));
                roundRepository.save(round);
                Player activePlayer = round.getActivePlayer();
                if (activePlayer.getDisconnectedAt() != null) {
                    activePlayer.setDisconnectedAt(resumedAt);
                    playerRepository.save(activePlayer);
                }
            }
            case COUNTDOWN -> {
                round.setLockedInAt(resumedAt);
                roundRepository.save(round);
            }
            case BETTING -> {
                round.setBettingWindowEndsAt(resumedAt.plus(RoundTiming.BETTING_WINDOW));
                roundRepository.save(round);
            }
            case SCORED -> {
                round.setScoredAt(resumedAt);
                roundRepository.save(round);
            }
            default -> {
            }
        }
    }
}
