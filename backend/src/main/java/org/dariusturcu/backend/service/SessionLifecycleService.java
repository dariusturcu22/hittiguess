package org.dariusturcu.backend.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.dariusturcu.backend.history.GameCompleted;
import org.dariusturcu.backend.history.GameHistoryService;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.LeaderboardEntryDTO;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.PlayerResultDTO;
import org.dariusturcu.backend.model.session.Round;
import org.dariusturcu.backend.model.session.RoundTiming;
import org.dariusturcu.backend.model.session.SessionResultsDTO;
import org.dariusturcu.backend.model.session.SessionStatus;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.dariusturcu.backend.repository.PlayerRepository;
import org.dariusturcu.backend.repository.RoundRepository;
import org.dariusturcu.backend.websocket.SessionBroadcastEvent;
import org.dariusturcu.backend.websocket.SessionEventType;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.function.ToIntFunction;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Transactional
@Slf4j
public class SessionLifecycleService {

    private static final int MINIMUM_PLAYERS = 2;
    private static final int FIRST_RANK = 1;

    private final GameSessionStore gameSessionStore;
    private final GameSessionRepository gameSessionRepository;
    private final PlayerRepository playerRepository;
    private final RoundRepository roundRepository;
    private final SessionResultsStore resultsStore;
    private final ApplicationEventPublisher eventPublisher;
    private final GroupSessionStateService groupSessionStateService;

    public SessionResultsDTO completeSession(Long sessionId) {
        GameSession session = gameSessionStore.lockAndGetSession(sessionId);
        session.setStatus(SessionStatus.COMPLETED);
        gameSessionRepository.save(session);

        SessionResultsDTO results = buildResults(session);
        Set<Long> playerUserIds = session.getPlayers().stream()
                .map(player -> player.getUser().getId())
                .collect(Collectors.toSet());
        resultsStore.store(session.getGroupId(), results, playerUserIds);
        String endingReason = session.getPlayers().stream().anyMatch(player -> player.hasWon(session.getWinConditionCardCount()))
                ? GameHistoryService.TARGET_REACHED
                : GameHistoryService.SONGS_EXHAUSTED;
        eventPublisher.publishEvent(new GameCompleted(session, results, endingReason));
        eventPublisher.publishEvent(new SessionBroadcastEvent(SessionEventType.SESSION_ENDED, session.getId(), results));

        Long groupId = session.getGroupId();
        purgeSession(session);
        groupSessionStateService.recordGameSessionEnded(groupId);
        return results;
    }

    public void abandonSession(Long sessionId) {
        GameSession session = gameSessionStore.lockAndGetSession(sessionId);
        eventPublisher.publishEvent(new GameCompleted(session, buildResults(session), GameHistoryService.INTERRUPTED));
        session.setStatus(SessionStatus.ABANDONED);
        gameSessionRepository.save(session);
        eventPublisher.publishEvent(new SessionBroadcastEvent(SessionEventType.SESSION_ENDED, session.getId(), null));

        Long groupId = session.getGroupId();
        purgeSession(session);
        groupSessionStateService.recordGameSessionEnded(groupId);
    }

    // No-op if a reconnect cleared the zero-connected mark or a later drop moved it.
    public void checkAutoAbandonEffect(Long sessionId, Instant scheduledZeroConnectedSince) {
        gameSessionStore.lockSession(sessionId);
        GameSession session = gameSessionRepository.findById(sessionId).orElse(null);
        if (session == null || session.getStatus() != SessionStatus.IN_PROGRESS
                || scheduledZeroConnectedSince == null
                || !Objects.equals(session.getZeroConnectedSince(), scheduledZeroConnectedSince)) {
            return;
        }
        abandonSession(sessionId);
    }

    public boolean endSessionWhenTooFewPlayersRemain(GameSession session) {
        long remainingActivePlayers = session.getPlayers().stream()
                .filter(candidate -> candidate.getStatus() == org.dariusturcu.backend.model.session.PlayerStatus.ACTIVE)
                .count();
        if (remainingActivePlayers >= MINIMUM_PLAYERS) {
            return false;
        }
        if (anyPlayerHasWon(session)) {
            completeSession(session.getId());
        } else {
            abandonSession(session.getId());
        }
        return true;
    }

    // Socket presence is in-memory, so restart recovery marks players disconnected and stores fresh disconnect
    // marks. The dispatcher reads every deadline from the database after its start.
    public void recoverInProgressSessions() {
        for (GameSession session : gameSessionRepository.findByStatus(SessionStatus.IN_PROGRESS)) {
            try {
                recoverSession(session.getId());
            } catch (RuntimeException exception) {
                log.warn("Recovery skipped for session {}: {}", session.getId(), exception.getMessage());
            }
        }
    }

    public void recoverSession(Long sessionId) {
        GameSession session = gameSessionStore.lockAndGetSession(sessionId);
        Instant recoveredAt = GameSessionTime.now();
        for (Player player : session.getPlayers()) {
            if (player.getStatus() != org.dariusturcu.backend.model.session.PlayerStatus.LEFT) {
                player.setConnected(false);
                player.setDisconnectedAt(recoveredAt);
                playerRepository.save(player);
            }
        }
        if (session.getZeroConnectedSince() == null) {
            session.setZeroConnectedSince(recoveredAt);
            gameSessionRepository.save(session);
        }

        Round round = gameSessionStore.getCurrentRound(session);
        if (round != null && round.getStatus() == org.dariusturcu.backend.model.session.RoundStatus.AWAITING_PLACEMENT
                && round.getPlacementEndsAt() == null) {
            round.setPlacementEndsAt(recoveredAt.plus(RoundTiming.PLACEMENT_WINDOW));
            roundRepository.save(round);
        }
    }

    private void purgeSession(GameSession session) {
        List<Round> rounds = roundRepository.findBySessionOrderByRoundNumberAsc(session);
        roundRepository.deleteAll(rounds);
        gameSessionRepository.delete(session);
    }

    private SessionResultsDTO buildResults(GameSession session) {
        List<Player> competitors = CompetitorRules.competitors(session,
                roundRepository.findBySessionOrderByRoundNumberAsc(session));
        List<Player> byCardCountDescending = competitors.stream()
                .sorted(Comparator.comparingInt((Player player) -> player.getTimeline().size()).reversed())
                .toList();
        List<PlayerResultDTO> ranking = byCardCountDescending.stream()
                .map(player -> new PlayerResultDTO(player.getId(), player.getDisplayName(), player.getTimeline().size(),
                        competitionRank(byCardCountDescending, candidate -> candidate.getTimeline().size(), player),
                        player.getAvatarUrl(), player.getTurnOrder()))
                .toList();

        return new SessionResultsDTO(session.getGroupId(), ranking,
                leaderboard(competitors, Player::getTotalArtistsGuessed),
                leaderboard(competitors, Player::getTotalTitlesGuessed));
    }

    private List<LeaderboardEntryDTO> leaderboard(List<Player> competitors, ToIntFunction<Player> value) {
        List<Player> byValueDescending = competitors.stream()
                .sorted(Comparator.comparingInt(value).reversed())
                .toList();
        return byValueDescending.stream()
                .map(player -> new LeaderboardEntryDTO(player.getId(), player.getDisplayName(), value.applyAsInt(player),
                        competitionRank(byValueDescending, value, player), player.getAvatarUrl(), player.getTurnOrder()))
                .toList();
    }

    // Competition rank: ties share rank and skip subsequent ranks.
    private int competitionRank(List<Player> players, ToIntFunction<Player> value, Player player) {
        int playerValue = value.applyAsInt(player);
        long playersAhead = players.stream().filter(candidate -> value.applyAsInt(candidate) > playerValue).count();
        return FIRST_RANK + (int) playersAhead;
    }

    private boolean anyPlayerHasWon(GameSession session) {
        return session.getPlayers().stream().anyMatch(player -> player.hasWon(session.getWinConditionCardCount()));
    }
}
