package org.dariusturcu.backend.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.dariusturcu.backend.model.group.AudioCheckStatus;
import org.dariusturcu.backend.model.group.DjMode;
import org.dariusturcu.backend.model.group.PlayMode;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.PlayerStatus;
import org.dariusturcu.backend.model.session.Round;
import org.dariusturcu.backend.model.session.RoundStatus;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.dariusturcu.backend.repository.PlayerRepository;
import org.dariusturcu.backend.repository.RoundRepository;
import org.dariusturcu.backend.websocket.SessionEventType;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Comparator;
import java.util.Optional;
import java.util.function.BooleanSupplier;

@Service
@RequiredArgsConstructor
@Transactional
@Slf4j
public class SessionPresenceService {

    private final GameSessionStore gameSessionStore;
    private final GameSessionRepository gameSessionRepository;
    private final PlayerRepository playerRepository;
    private final RoundRepository roundRepository;
    private final GameSessionRoundEngine gameSessionRoundEngine;
    private final SessionLifecycleService sessionLifecycleService;
    private final SessionAudioPauseService sessionAudioPauseService;
    private final GroupService groupService;

    public void disconnectPlayer(Long sessionId, Long userId) {
        disconnectPlayer(sessionId, userId, () -> false);
    }

    // Socket presence check runs under the session lock to avoid racing reconnects.
    public void disconnectPlayer(Long sessionId, Long userId, BooleanSupplier hasOpenSocket) {
        GameSession session = gameSessionStore.lockAndGetSession(sessionId);
        if (hasOpenSocket.getAsBoolean()) {
            return;
        }
        Player player = gameSessionStore.findPlayerByUserId(session, userId);

        player.setConnected(false);
        Instant disconnectedAt = GameSessionTime.now();
        player.setDisconnectedAt(disconnectedAt);
        playerRepository.save(player);

        boolean everyPlayerDisconnected = session.getPlayers().stream().noneMatch(Player::isConnected);
        if (everyPlayerDisconnected && session.getZeroConnectedSince() == null) {
            session.setZeroConnectedSince(GameSessionTime.now());
            gameSessionRepository.save(session);
        }
    }

    // Reconnect restores isConnected only; LEFT status is permanent for the session.
    public void reconnectPlayer(Long sessionId, Long userId) {
        reconnectPlayer(sessionId, userId, () -> true);
    }

    public void reconnectPlayer(Long sessionId, Long userId, BooleanSupplier hasOpenSocket) {
        GameSession session = gameSessionStore.lockAndGetSession(sessionId);
        if (!hasOpenSocket.getAsBoolean()) {
            return;
        }
        Player player = gameSessionStore.findPlayerByUserId(session, userId);
        if (player.isConnected() && player.getDisconnectedAt() == null && session.getZeroConnectedSince() == null) {
            return;
        }

        player.setConnected(true);
        player.setDisconnectedAt(null);
        playerRepository.save(player);

        if (session.getZeroConnectedSince() != null) {
            session.setZeroConnectedSince(null);
            gameSessionRepository.save(session);
        }
    }

    public void leaveGame(Long sessionId, Long userId) {
        Long groupId = gameSessionStore.lockAndGetSession(sessionId).getGroupId();
        // The TV is a member of the group and not a player, so only its membership ends.
        if (!groupService.isTvOfGroup(groupId, userId)) {
            leavePlayer(sessionId, userId);
        }
        groupService.leaveGroupMembershipIfPresent(groupId, userId);
    }

    public void leavePlayer(Long sessionId, Long userId) {
        GameSession session = gameSessionStore.lockAndGetSession(sessionId);
        Player player = gameSessionStore.findPlayerByUserId(session, userId);
        if (player.getStatus() == PlayerStatus.LEFT) {
            return;
        }

        player.setStatus(PlayerStatus.LEFT);
        player.setConnected(false);
        playerRepository.save(player);

        Round currentRound = gameSessionStore.getCurrentRound(session);
        boolean isUnscoredRound = currentRound != null && currentRound.getStatus() != RoundStatus.SCORED;
        boolean isActivePlayerLeavingUnlockedTurn = isUnscoredRound
                && currentRound.getStatus() == RoundStatus.AWAITING_PLACEMENT
                && currentRound.getActivePlayer().getId().equals(player.getId());
        boolean isActivePlayerLeavingLockedTurn = isUnscoredRound
                && currentRound.getStatus() != RoundStatus.AWAITING_PLACEMENT
                && currentRound.getActivePlayer().getId().equals(player.getId());
        if (session.getDjMode() == DjMode.FIXED && player.getId().equals(session.getFixedDjPlayerId())) {
            handOverFixedDjRole(session, isUnscoredRound ? currentRound.getActivePlayer() : null, player);
        }
        if (isActivePlayerLeavingUnlockedTurn) {
            currentRound.setPlacementCorrect(false);
            currentRound.setPlacedPosition(null);
            roundRepository.save(currentRound);
            gameSessionRoundEngine.scoreRoundEffect(currentRound.getId());
            sessionAudioPauseService.reevaluateAudioPause(session);
            return;
        }
        if (isUnscoredRound && currentRound.getDjPlayer().getId().equals(player.getId())) {
            handOverDjRole(session, currentRound, player);
        }
        if (!isActivePlayerLeavingLockedTurn && sessionLifecycleService.endSessionWhenTooFewPlayersRemain(session)) {
            return;
        }
        sessionAudioPauseService.reevaluateAudioPause(session);
        if (currentRound != null) {
            gameSessionStore.publishRoundEvent(SessionEventType.PLAYER_LEFT, session, currentRound);
        }
        // A resume restarts the betting window, so a paused game keeps betting open.
        if (isUnscoredRound && !sessionAudioPauseService.isPaused(session)) {
            gameSessionRoundEngine.closeBettingIfEveryoneDecided(currentRound);
        }
    }

    private void handOverDjRole(GameSession session, Round round, Player leavingDj) {
        Long activePlayerId = round.getActivePlayer().getId();
        Optional<Player> replacement = session.getPlayers().stream()
                .filter(candidate -> candidate.getStatus() == PlayerStatus.ACTIVE)
                .filter(candidate -> !candidate.getId().equals(activePlayerId))
                .min(Comparator.comparing((Player candidate) -> !candidate.getId().equals(session.getFixedDjPlayerId()))
                        .thenComparing(candidate -> candidate.getAudioStatus() != AudioCheckStatus.OK)
                        .thenComparing(candidate -> !candidate.isCanDj())
                        .thenComparingInt(candidate -> turnDistance(session, leavingDj, candidate)));
        if (replacement.isEmpty()) {
            log.debug("No player left to take over as DJ for round {}", round.getId());
            return;
        }
        round.setDjPlayer(replacement.get());
        roundRepository.save(round);
    }

    private void handOverFixedDjRole(GameSession session, Player currentActivePlayer, Player leavingDj) {
        Long currentActivePlayerId = currentActivePlayer != null ? currentActivePlayer.getId() : null;
        // Room mode shares no audio, so any player there can take over the DJ role.
        boolean isRoomMode = session.getPlayMode() == PlayMode.ROOM;
        Optional<Player> replacement = session.getPlayers().stream()
                .filter(candidate -> candidate.getStatus() == PlayerStatus.ACTIVE)
                .filter(candidate -> isRoomMode || candidate.isCanDj())
                .filter(candidate -> !candidate.getId().equals(currentActivePlayerId))
                .min(Comparator.comparing((Player candidate) -> candidate.getAudioStatus() != AudioCheckStatus.OK)
                        .thenComparingInt(candidate -> turnDistance(session, leavingDj, candidate)));
        if (replacement.isEmpty()) {
            return;
        }
        Player newFixedDj = replacement.get();
        session.setFixedDjPlayerId(newFixedDj.getId());
        gameSessionRepository.save(session);
        newFixedDj.setHeldFixedDj(true);
        if (!isRoomMode && newFixedDj.getAudioStatus() != AudioCheckStatus.OK) {
            newFixedDj.setAudioStatus(AudioCheckStatus.NOT_SHARED);
            newFixedDj.setAudioCaptureId(null);
        }
        playerRepository.save(newFixedDj);
    }

    private int turnDistance(GameSession session, Player from, Player to) {
        int playerCount = session.getPlayers().size();
        return Math.floorMod(to.getTurnOrder() - from.getTurnOrder(), playerCount);
    }
}
