package org.dariusturcu.backend.scheduling;

import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.model.group.AudioCheckStatus;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.PlayerStatus;
import org.dariusturcu.backend.model.session.RoundTiming;
import org.dariusturcu.backend.model.session.SessionStatus;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.dariusturcu.backend.repository.PlayerRepository;
import org.dariusturcu.backend.repository.RoundRepository;
import org.dariusturcu.backend.service.SessionAudioRules;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * Derives every pending game transition from stored state. The database is the only source of deadlines, so a
 * restart or a failed transition loses nothing: the next read finds the same transition still pending.
 */
@Component
@RequiredArgsConstructor
public class GameDeadlineReader {

    private final RoundRepository roundRepository;
    private final GameSessionRepository gameSessionRepository;
    private final PlayerRepository playerRepository;

    @Transactional(readOnly = true)
    public List<PendingTransition> pendingTransitions() {
        List<PendingTransition> pending = new ArrayList<>();
        for (CurrentRoundDeadlines round : roundRepository.findCurrentRoundDeadlines(SessionStatus.IN_PROGRESS)) {
            addRoundTransitions(round, pending);
        }
        for (ZeroConnectedSession session : gameSessionRepository.findZeroConnectedSessions(SessionStatus.IN_PROGRESS)) {
            pending.add(new PendingTransition(TransitionKind.AUTO_ABANDON, session.sessionId(),
                    session.zeroConnectedSince(), session.zeroConnectedSince().plus(RoundTiming.AUTO_ABANDON_DELAY)));
        }
        List<Player> disconnectedPlayers = playerRepository.findDisconnectedPlayersWithAudioShare(
                SessionStatus.IN_PROGRESS, PlayerStatus.LEFT, AudioCheckStatus.NOT_SHARED);
        for (Player player : disconnectedPlayers) {
            if (isRequiredSharer(player)) {
                pending.add(new PendingTransition(TransitionKind.DJ_DISCONNECT_GRACE, player.getId(),
                        player.getDisconnectedAt(), player.getDisconnectedAt().plus(RoundTiming.DJ_DISCONNECT_GRACE)));
            }
        }
        return pending;
    }

    private void addRoundTransitions(CurrentRoundDeadlines round, List<PendingTransition> pending) {
        switch (round.status()) {
            case AWAITING_PLACEMENT -> addPlacementTransitions(round, pending);
            case COUNTDOWN -> addIfStored(pending, TransitionKind.COUNTDOWN_END, round.roundId(), round.lockedInAt(),
                    round.lockedInAt() == null ? null : round.lockedInAt().plus(RoundTiming.LOCK_IN_COUNTDOWN));
            case BETTING -> addIfStored(pending, TransitionKind.BETTING_END, round.roundId(),
                    round.bettingWindowEndsAt(), round.bettingWindowEndsAt());
            case REVEALED -> pending.add(new PendingTransition(TransitionKind.REVEAL, round.roundId(), null, Instant.EPOCH));
            case SCORED -> addIfStored(pending, TransitionKind.REVEAL_HOLD_END, round.roundId(), round.scoredAt(),
                    round.scoredAt() == null ? null : round.scoredAt().plus(RoundTiming.REVEAL_HOLD));
        }
    }

    private void addPlacementTransitions(CurrentRoundDeadlines round, List<PendingTransition> pending) {
        Instant placementEndsAt = round.placementEndsAt();
        if (placementEndsAt == null) {
            return;
        }
        pending.add(new PendingTransition(TransitionKind.PLACEMENT_TIMEOUT, round.roundId(), placementEndsAt,
                placementEndsAt));
        Instant disconnectedAt = round.activePlayerDisconnectedAt();
        Instant turnStartedAt = placementEndsAt.minus(RoundTiming.PLACEMENT_WINDOW);
        if (disconnectedAt != null && round.activePlayerStatus() != PlayerStatus.LEFT) {
            Instant turnTimeoutStartsAt = disconnectedAt.isBefore(turnStartedAt) ? turnStartedAt : disconnectedAt;
            pending.add(new PendingTransition(TransitionKind.TURN_TIMEOUT, round.activePlayerId(), disconnectedAt,
                    turnTimeoutStartsAt.plus(RoundTiming.ACTIVE_PLAYER_TURN_TIMEOUT)));
        }
    }

    private static void addIfStored(List<PendingTransition> pending, TransitionKind kind, Long targetId,
            Instant expectedStamp, Instant dueAt) {
        if (expectedStamp != null) {
            pending.add(new PendingTransition(kind, targetId, expectedStamp, dueAt));
        }
    }

    private static boolean isRequiredSharer(Player player) {
        return SessionAudioRules.requiredSharers(player.getSession()).stream()
                .anyMatch(sharer -> sharer.getId().equals(player.getId()));
    }
}
