package org.dariusturcu.backend.service;

import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.exception.ResourceType;
import org.dariusturcu.backend.model.group.DjMode;
import org.dariusturcu.backend.model.session.Bet;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.PlaceCardRequest;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.PlayerCard;
import org.dariusturcu.backend.model.session.PlayerStatus;
import org.dariusturcu.backend.model.session.Round;
import org.dariusturcu.backend.model.session.RoundStatus;
import org.dariusturcu.backend.model.session.RoundTiming;
import org.dariusturcu.backend.model.session.SessionStatus;
import org.dariusturcu.backend.model.session.SongSkipReason;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.repository.BetRepository;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.dariusturcu.backend.repository.PlayerRepository;
import org.dariusturcu.backend.repository.RoundRepository;
import org.dariusturcu.backend.repository.SongRepository;
import org.dariusturcu.backend.research.ScoredTurn;
import org.dariusturcu.backend.websocket.SessionEventType;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Transactional
public class GameSessionRoundEngine {

    private static final Set<RoundStatus> SKIPPABLE_STATUSES =
            Set.of(RoundStatus.AWAITING_PLACEMENT, RoundStatus.COUNTDOWN, RoundStatus.BETTING);

    private final GameSessionRepository gameSessionRepository;
    private final PlayerRepository playerRepository;
    private final RoundRepository roundRepository;
    private final BetRepository betRepository;
    private final SongRepository songRepository;
    private final GameSessionStore gameSessionStore;
    private final SessionAudioPauseService sessionAudioPauseService;
    private final SessionLifecycleService sessionLifecycleService;
    private final SessionGuessService sessionGuessService;
    private final SongReportService songReportService;
    private final ApplicationEventPublisher eventPublisher;

    public void createRound(GameSession session, Player activePlayer, Player djPlayer) {
        Round savedRound = startRound(session, activePlayer, djPlayer,
                session.getCurrentRoundNumber() + 1, session.getCurrentGameRoundNumber());

        gameSessionStore.publishRoundEvent(SessionEventType.ROUND_STARTED, session, savedRound);
        if (savedRound.getRoundNumber() > 1) {
            gameSessionStore.publishRoundEvent(SessionEventType.NEXT_ROUND, session, savedRound);
        }
    }

    // Replaces the round rather than rewriting it, so deadlines, link-outs and client state tied to the
    // old round id cannot apply to the new song.
    public void skipSong(Long sessionId, Long userId, SongSkipReason reason) {
        if (reason == null) {
            throw new IllegalArgumentException("Pick a reason for skipping the song");
        }
        GameSession session = gameSessionStore.lockAndGetSession(sessionId);
        Player player = gameSessionStore.findPlayerByUserId(session, userId);
        Round round = gameSessionStore.requireCurrentRound(session);

        if (!round.getDjPlayer().getId().equals(player.getId())) {
            throw new AccessDeniedException("Only the DJ for this round can skip the song");
        }
        if (session.getStatus() != SessionStatus.IN_PROGRESS) {
            throw new ConflictException("This game is no longer in progress");
        }
        sessionAudioPauseService.requireNotPaused(session);
        if (round.getActivePlayer().getStatus() == PlayerStatus.LEFT) {
            throw new ConflictException("The active player has left, so this round cannot be skipped");
        }
        if (!SKIPPABLE_STATUSES.contains(round.getStatus())) {
            throw new ConflictException("The song is already revealed, so it cannot be skipped");
        }
        if (session.getSkipsRemaining() == 0) {
            throw new ConflictException("No skips left in this game");
        }

        session.setSkipsUsed(session.getSkipsUsed() + 1);
        songReportService.reportSkippedSong(player.getUser(), round.getSong(), reason);
        returnBetTokens(round);
        sessionGuessService.revertGuessRewards(round);
        roundRepository.delete(round);
        roundRepository.flush();

        if (peekNextSongId(session).isEmpty()) {
            gameSessionRepository.save(session);
            sessionLifecycleService.completeSession(sessionId);
            return;
        }
        Round replacement = startRound(session, round.getActivePlayer(), round.getDjPlayer(),
                round.getRoundNumber(), round.getGameRoundNumber());
        gameSessionStore.publishRoundEvent(SessionEventType.SONG_SKIPPED, session, replacement);
    }

    private Round startRound(GameSession session, Player activePlayer, Player djPlayer, int turnNumber, int gameRoundNumber) {
        Long nextSongId = popNextSongId(session);
        Song song = songRepository.findById(nextSongId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.SONG, nextSongId));

        Round round = new Round();
        round.setSession(session);
        round.setRoundNumber(turnNumber);
        round.setGameRoundNumber(gameRoundNumber);
        round.setActivePlayer(activePlayer);
        round.setDjPlayer(djPlayer);
        round.setSong(song);
        round.setStatus(RoundStatus.AWAITING_PLACEMENT);
        round.setPlacementEndsAt(GameSessionTime.now().plus(RoundTiming.PLACEMENT_WINDOW));
        Round savedRound = roundRepository.save(round);

        session.setCurrentRoundNumber(savedRound.getRoundNumber());
        gameSessionRepository.save(session);
        return savedRound;
    }

    private void returnBetTokens(Round round) {
        for (Bet bet : betRepository.findByRoundId(round.getId())) {
            Player bettor = bet.getPlayer();
            bettor.setTokenCount(bettor.getTokenCount() + 1);
        }
    }

    public void lockInPlacement(Long sessionId, Long userId, PlaceCardRequest request) {
        GameSession session = gameSessionStore.lockAndGetSession(sessionId);
        Player player = gameSessionStore.findPlayerByUserId(session, userId);
        Round round = gameSessionStore.requireCurrentRound(session);

        if (!round.getActivePlayer().getId().equals(player.getId())) {
            throw new AccessDeniedException("Only the active player can place a card this round");
        }
        if (round.getStatus() != RoundStatus.AWAITING_PLACEMENT) {
            throw new ConflictException("This round has already locked in a placement");
        }
        sessionAudioPauseService.requireNotPaused(session);

        boolean isCorrect = isPlacementCorrect(player, request.position(), round.getSong().getReleaseYear());
        round.setPlacedPosition(request.position());
        round.setPlacementCorrect(isCorrect);
        Instant lockedInAt = GameSessionTime.now();
        round.setLockedInAt(lockedInAt);
        round.setStatus(RoundStatus.COUNTDOWN);
        Round savedRound = roundRepository.save(round);

        gameSessionStore.publishRoundEvent(SessionEventType.GUESS_LOCKED, session, savedRound);
    }

    // No-op if a resume restarted the countdown and moved lockedInAt.
    public void startBettingWindowEffect(Long roundId, Instant scheduledLockedInAt) {
        gameSessionStore.lockSessionOfRound(roundId);
        Round round = roundRepository.findById(roundId).orElse(null);
        if (round == null || !Objects.equals(round.getLockedInAt(), scheduledLockedInAt)) {
            return;
        }
        startBettingWindowEffect(roundId);
    }

    public void startBettingWindowEffect(Long roundId) {
        gameSessionStore.lockSessionOfRound(roundId);
        Round round = roundRepository.findById(roundId).orElse(null);
        if (round == null || round.getStatus() != RoundStatus.COUNTDOWN
                || sessionAudioPauseService.isPaused(round.getSession())) {
            return;
        }

        boolean anyEligibleBettorHasAToken = eligibleBettors(round).stream().anyMatch(bettor -> bettor.getTokenCount() > 0);
        if (!anyEligibleBettorHasAToken) {
            round.setStatus(RoundStatus.REVEALED);
            roundRepository.save(round);
            revealEffect(roundId);
            return;
        }

        Instant bettingWindowEndsAt = GameSessionTime.now().plus(RoundTiming.BETTING_WINDOW);
        round.setBettingWindowEndsAt(bettingWindowEndsAt);
        round.setStatus(RoundStatus.BETTING);
        Round savedRound = roundRepository.save(round);
        gameSessionStore.publishRoundEvent(SessionEventType.BETTING_OPENED, savedRound.getSession(), savedRound);
    }

    public void placeBet(Long sessionId, Long userId, int position) {
        GameSession session = gameSessionStore.lockAndGetSession(sessionId);
        Player player = gameSessionStore.findPlayerByUserId(session, userId);
        Round round = gameSessionStore.requireCurrentRound(session);

        if (round.getStatus() != RoundStatus.BETTING) {
            throw new ConflictException("Betting is not open for this round");
        }
        sessionAudioPauseService.requireNotPaused(session);
        boolean isEligible = eligibleBettors(round).stream().anyMatch(bettor -> bettor.getId().equals(player.getId()));
        if (!isEligible) {
            throw new AccessDeniedException("This player cannot bet on this round");
        }
        if (player.getTokenCount() <= 0) {
            throw new ConflictException("This player has no token to bet with");
        }
        if (position == round.getPlacedPosition()) {
            throw new IllegalArgumentException(
                    "Cannot bet on the gap the active player already placed their own card in");
        }
        // Validates position bounds on the active player's timeline before inserting the bet.
        isPlacementCorrect(round.getActivePlayer(), position, round.getSong().getReleaseYear());

        // The session lock makes this check safe, and a failed insert would end the transaction without a reason.
        if (betRepository.existsByRoundIdAndPosition(round.getId(), position)) {
            throw new ConflictException("Another player already bet on this spot");
        }
        betRepository.insertBet(round.getId(), player.getId(), position, GameSessionTime.now());
        playerRepository.deductToken(player.getId());

        // Re-read round because deductToken's modifying query clears the persistence context.
        Round roundAfterBet = gameSessionStore.getRound(round.getId());
        gameSessionStore.publishRoundEvent(SessionEventType.BET_PLACED, session, roundAfterBet);
        closeBettingIfEveryoneDecided(roundAfterBet);
    }

    public void skipBetting(Long sessionId, Long userId) {
        GameSession session = gameSessionStore.lockAndGetSession(sessionId);
        Player player = gameSessionStore.findPlayerByUserId(session, userId);
        Round round = gameSessionStore.requireCurrentRound(session);
        if (round.getStatus() != RoundStatus.BETTING) {
            return;
        }
        sessionAudioPauseService.requireNotPaused(session);
        boolean isEligible = eligibleBettors(round).stream().anyMatch(bettor -> bettor.getId().equals(player.getId()));
        if (!isEligible) {
            throw new AccessDeniedException("Only a player who can still bet this round can skip betting");
        }
        if (!round.getBettingSkippedPlayerIds().add(player.getId())) {
            return;
        }
        Round savedRound = roundRepository.save(round);
        gameSessionStore.publishRoundEvent(SessionEventType.BETTING_SKIP_VOTED, session, savedRound);
        closeBettingIfEveryoneDecided(savedRound);
    }

    public void closeBettingIfEveryoneDecided(Round round) {
        if (round.getStatus() != RoundStatus.BETTING) {
            return;
        }
        boolean anyTokenHolderUndecided = eligibleBettors(round).stream()
                .anyMatch(bettor -> bettor.getTokenCount() > 0 && !round.getBettingSkippedPlayerIds().contains(bettor.getId()));
        if (anyTokenHolderUndecided) {
            return;
        }
        round.setStatus(RoundStatus.REVEALED);
        roundRepository.save(round);
        revealEffect(round.getId());
    }

    // No-op if a resume restarted the betting window.
    public void revealEffect(Long roundId, Instant scheduledBettingWindowEndsAt) {
        gameSessionStore.lockSessionOfRound(roundId);
        Round round = roundRepository.findById(roundId).orElse(null);
        if (round == null || !Objects.equals(round.getBettingWindowEndsAt(), scheduledBettingWindowEndsAt)) {
            return;
        }
        revealEffect(roundId);
    }

    public void revealEffect(Long roundId) {
        gameSessionStore.lockSessionOfRound(roundId);
        Round round = roundRepository.findById(roundId).orElse(null);
        if (round == null || round.getStatus() == RoundStatus.SCORED
                || sessionAudioPauseService.isPaused(round.getSession())) {
            return;
        }
        if (round.getRevealedAt() == null) {
            round.setRevealedAt(GameSessionTime.now());
            round.setStatus(RoundStatus.REVEALED);
            round = roundRepository.save(round);
        }
        gameSessionStore.publishRoundEvent(SessionEventType.REVEAL_TRIGGERED, round.getSession(), round);
        scoreRoundEffect(roundId);
    }

    // Applies round scoring; timeout and leave paths set placementCorrect=false before calling this.
    public void scoreRoundEffect(Long roundId) {
        gameSessionStore.lockSessionOfRound(roundId);
        Round round = gameSessionStore.getRound(roundId);
        if (round.getStatus() == RoundStatus.SCORED) {
            return;
        }
        GameSession session = round.getSession();
        Player activePlayer = round.getActivePlayer();
        Player cardWinner = null;
        round.setTimelineCardCount(activePlayer.getTimeline().size());
        int validInsertionSlots = 0;
        for (int insertionPosition = 0; insertionPosition <= activePlayer.getTimeline().size(); insertionPosition++) {
            if (isPlacementCorrect(activePlayer, insertionPosition, round.getSong().getReleaseYear())) {
                validInsertionSlots++;
            }
        }
        round.setValidInsertionSlotCount(validInsertionSlots);

        if (Boolean.TRUE.equals(round.getPlacementCorrect())) {
            activePlayer.insertCardAt(PlayerCard.of(round.getSong()), round.getPlacedPosition());
            cardWinner = activePlayer;
        } else {
            // Tied release years allow multiple valid gaps; earliest accepted bet wins.
            Bet winningBet = betRepository.findByRoundId(round.getId()).stream()
                    .filter(bet -> isPlacementCorrect(activePlayer, bet.getPosition(), round.getSong().getReleaseYear()))
                    .min(Comparator.comparing(Bet::getPlacedAt)
                            .thenComparing(Bet::getId, Comparator.nullsLast(Comparator.naturalOrder())))
                    .orElse(null);
            if (winningBet != null) {
                winningBet.setWon(true);
                Player bettor = winningBet.getPlayer();
                int insertionIndex = correctInsertionIndex(bettor, round.getSong().getReleaseYear());
                bettor.insertCardAt(PlayerCard.of(round.getSong()), insertionIndex);
                cardWinner = bettor;
            }
        }

        Instant scoredAt = GameSessionTime.now();
        round.setStatus(RoundStatus.SCORED);
        round.setScoredAt(scoredAt);
        Round savedRound = roundRepository.save(round);
        playerRepository.save(activePlayer);
        if (cardWinner != null && cardWinner != activePlayer) {
            playerRepository.save(cardWinner);
        }

        eventPublisher.publishEvent(new ScoredTurn(savedRound));
        gameSessionStore.publishRoundEvent(SessionEventType.ROUND_SCORED, session, savedRound);

        sessionLifecycleService.endSessionWhenTooFewPlayersRemain(session);
    }

    // No-op unless this is still the latest round in an active session with matching scoredAt.
    public void advanceRoundEffect(Long roundId, Instant scheduledScoredAt) {
        gameSessionStore.lockSessionOfRound(roundId);
        Round round = roundRepository.findById(roundId).orElse(null);
        if (round == null || !Objects.equals(round.getScoredAt(), scheduledScoredAt)) {
            return;
        }
        advanceRoundEffect(roundId);
    }

    public void advanceRoundEffect(Long roundId) {
        gameSessionStore.lockSessionOfRound(roundId);
        Round round = roundRepository.findById(roundId).orElse(null);
        if (round == null || round.getStatus() != RoundStatus.SCORED) {
            return;
        }
        GameSession session = round.getSession();
        if (session.getStatus() != SessionStatus.IN_PROGRESS || sessionAudioPauseService.isPaused(session)) {
            return;
        }
        boolean isLatestRound = roundRepository.findTopBySessionOrderByRoundNumberDesc(session)
                .map(latestRound -> latestRound.getId().equals(round.getId()))
                .orElse(false);
        if (!isLatestRound) {
            return;
        }
        advanceRound(session, round);
    }

    public void placementTimeoutEffect(Long roundId) {
        gameSessionStore.lockSessionOfRound(roundId);
        Round round = roundRepository.findById(roundId).orElse(null);
        if (round == null || round.getStatus() != RoundStatus.AWAITING_PLACEMENT
                || round.getSession().getStatus() != SessionStatus.IN_PROGRESS
                || sessionAudioPauseService.isPaused(round.getSession())) {
            return;
        }
        if (round.getPlacementEndsAt() != null && GameSessionTime.now().isBefore(round.getPlacementEndsAt())) {
            return;
        }
        round.setPlacementCorrect(false);
        round.setPlacedPosition(null);
        roundRepository.save(round);
        scoreRoundEffect(roundId);
    }

    public void turnTimeoutEffect(Long playerId, Instant disconnectedAt) {
        gameSessionStore.lockSessionOfPlayer(playerId);
        Player player = playerRepository.findById(playerId).orElse(null);
        if (player == null || player.getDisconnectedAt() == null
                || !player.getDisconnectedAt().equals(disconnectedAt)
                || player.getStatus() == PlayerStatus.LEFT) {
            return;
        }

        GameSession session = player.getSession();
        if (sessionAudioPauseService.isPaused(session)) {
            return;
        }
        Round currentRound = gameSessionStore.getCurrentRound(session);
        if (currentRound == null || currentRound.getStatus() != RoundStatus.AWAITING_PLACEMENT
                || !currentRound.getActivePlayer().getId().equals(playerId)) {
            return;
        }

        currentRound.setPlacementCorrect(false);
        currentRound.setPlacedPosition(null);
        roundRepository.save(currentRound);
        scoreRoundEffect(currentRound.getId());
    }

    public void turnTimeoutEffect(Long playerId) {
        Player player = playerRepository.findById(playerId).orElse(null);
        if (player == null || player.getDisconnectedAt() == null) {
            return;
        }
        turnTimeoutEffect(playerId, player.getDisconnectedAt());
    }

    private boolean isPlacementCorrect(Player player, int position, int newSongReleaseYear) {
        List<PlayerCard> timeline = player.getTimeline();
        if (position < 0 || position > timeline.size()) {
            throw new IllegalArgumentException("Placement position is out of range for this player's timeline");
        }
        boolean fitsAfterPreviousCard = position == 0 || timeline.get(position - 1).getReleaseYear() <= newSongReleaseYear;
        boolean fitsBeforeNextCard = position == timeline.size() || newSongReleaseYear <= timeline.get(position).getReleaseYear();
        return fitsAfterPreviousCard && fitsBeforeNextCard;
    }

    // Inserts a won card at the first valid position on the bettor's own timeline.
    private int correctInsertionIndex(Player player, int newSongReleaseYear) {
        List<PlayerCard> timeline = player.getTimeline();
        int index = 0;
        while (index < timeline.size() && timeline.get(index).getReleaseYear() <= newSongReleaseYear) {
            index++;
        }
        return index;
    }

    private List<Player> eligibleBettors(Round round) {
        Set<Long> playersWhoAlreadyBet = betRepository.findPlayerIdsByRoundId(round.getId());
        return round.getSession().getPlayers().stream()
                .filter(candidate -> candidate.getStatus() == PlayerStatus.ACTIVE)
                .filter(candidate -> !candidate.getId().equals(round.getActivePlayer().getId()))
                .filter(candidate -> !candidate.getId().equals(round.getDjPlayer().getId()))
                .filter(candidate -> !playersWhoAlreadyBet.contains(candidate.getId()))
                .toList();
    }

    private Long popNextSongId(GameSession session) {
        Integer queuePosition = session.getNextQueuePosition();
        Optional<Long> nextSongId = peekNextSongId(session);
        if (nextSongId.isEmpty()) {
            throw new ConflictException("No songs left in the group's playlists to continue the session");
        }
        if (queuePosition == null) {
            session.getSongQueue().removeFirst();
        } else {
            session.setNextQueuePosition(queuePosition + 1);
        }
        return nextSongId.get();
    }

    private Optional<Long> peekNextSongId(GameSession session) {
        Integer queuePosition = session.getNextQueuePosition();
        if (queuePosition == null) {
            return session.getSongQueue().stream().findFirst();
        }
        return gameSessionRepository.findQueuedSongId(session.getId(), queuePosition);
    }

    private void advanceRound(GameSession session, Round finishedRound) {
        if (peekNextSongId(session).isEmpty()) {
            sessionLifecycleService.completeSession(session.getId());
            return;
        }
        int previousActiveTurnOrder = finishedRound.getActivePlayer().getTurnOrder();

        Player nextActivePlayer;
        Player nextDjPlayer;
        if (session.getDjMode() == DjMode.FIXED) {
            Player fixedDjPlayer = playerRepository.findById(session.getFixedDjPlayerId())
                    .orElseThrow(() -> new IllegalStateException("Fixed DJ player is missing from a FIXED-dj-mode session"));
            boolean isFixedDjStillActive = fixedDjPlayer.getStatus() == PlayerStatus.ACTIVE;
            Set<Long> excludedFromActiveRotation = isFixedDjStillActive ? Set.of(fixedDjPlayer.getId()) : Set.of();
            nextActivePlayer = findNextEligiblePlayer(session, previousActiveTurnOrder, excludedFromActiveRotation);
            nextDjPlayer = isFixedDjStillActive
                    ? fixedDjPlayer
                    : findNextDjPlayer(session, nextActivePlayer.getTurnOrder(), Set.of(nextActivePlayer.getId()));
        } else {
            nextActivePlayer = findNextEligiblePlayer(session, previousActiveTurnOrder, Set.of());
            nextDjPlayer = findNextDjPlayer(session, nextActivePlayer.getTurnOrder(), Set.of(nextActivePlayer.getId()));
        }

        // Ends the game only after every player has had a turn in the winning round.
        boolean isRoundComplete = activePlayerIdsInCurrentRound(session).contains(nextActivePlayer.getId());
        if (isRoundComplete) {
            if (anyPlayerHasWon(session)) {
                sessionLifecycleService.completeSession(session.getId());
                return;
            }
            session.setCurrentGameRoundNumber(session.getCurrentGameRoundNumber() + 1);
        }

        createRound(session, nextActivePlayer, nextDjPlayer);
    }

    private Set<Long> activePlayerIdsInCurrentRound(GameSession session) {
        return roundRepository.findBySessionOrderByRoundNumberAsc(session).stream()
                .filter(round -> round.getGameRoundNumber() == session.getCurrentGameRoundNumber())
                .map(round -> round.getActivePlayer().getId())
                .collect(Collectors.toSet());
    }

    private boolean anyPlayerHasWon(GameSession session) {
        return session.getPlayers().stream().anyMatch(player -> player.hasWon(session.getWinConditionCardCount()));
    }

    private Player findNextDjPlayer(GameSession session, int fromTurnOrder, Set<Long> excludedPlayerIds) {
        Set<Long> excludedIncludingIncapable = new java.util.HashSet<>(excludedPlayerIds);
        session.getPlayers().stream().filter(player -> !player.isCanDj()).forEach(player -> excludedIncludingIncapable.add(player.getId()));
        try {
            return findNextEligiblePlayer(session, fromTurnOrder, excludedIncludingIncapable);
        } catch (ConflictException noCapablePlayer) {
            return findNextEligiblePlayer(session, fromTurnOrder, excludedPlayerIds);
        }
    }

    private Player findNextEligiblePlayer(GameSession session, int fromTurnOrder, Set<Long> excludedPlayerIds) {
        Map<Integer, Player> playersByTurnOrder = session.getPlayers().stream()
                .collect(Collectors.toMap(Player::getTurnOrder, player -> player));
        int totalPlayers = playersByTurnOrder.size();

        for (int offset = 1; offset <= totalPlayers; offset++) {
            int candidateTurnOrder = (fromTurnOrder + offset) % totalPlayers;
            Player candidate = playersByTurnOrder.get(candidateTurnOrder);
            if (candidate != null && candidate.getStatus() == PlayerStatus.ACTIVE
                    && !excludedPlayerIds.contains(candidate.getId())) {
                return candidate;
            }
        }
        throw new ConflictException("No eligible player remains to take the next turn");
    }
}
