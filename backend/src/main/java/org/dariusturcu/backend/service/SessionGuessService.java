package org.dariusturcu.backend.service;

import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.model.session.CorrectGuessDTO;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.Guess;
import org.dariusturcu.backend.model.session.GuessResultDTO;
import org.dariusturcu.backend.model.session.GuessStateDTO;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.PlayerStatus;
import org.dariusturcu.backend.model.session.Round;
import org.dariusturcu.backend.model.session.RoundStatus;
import org.dariusturcu.backend.model.session.TitleArtistGuessRequest;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.song.SongArtist;
import org.dariusturcu.backend.repository.GuessRepository;
import org.dariusturcu.backend.repository.PlayerRepository;
import org.dariusturcu.backend.util.GuessMatcher;
import org.dariusturcu.backend.websocket.GuessResultEvent;
import org.dariusturcu.backend.websocket.SessionBroadcastEvent;
import org.dariusturcu.backend.websocket.SessionEventType;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

@Service
@RequiredArgsConstructor
@Transactional
public class SessionGuessService {

    private static final int MINIMUM_CORRECT_ARTISTS_FOR_TOKEN = 1;

    private final GameSessionStore gameSessionStore;
    private final GuessRepository guessRepository;
    private final PlayerRepository playerRepository;
    private final ApplicationEventPublisher eventPublisher;

    public void submitTitleArtistGuess(Long sessionId, Long userId, TitleArtistGuessRequest request) {
        GameSession session = gameSessionStore.lockAndGetSession(sessionId);
        Player player = gameSessionStore.findPlayerByUserId(session, userId);
        Round round = gameSessionStore.requireCurrentRound(session);

        if (player.getStatus() == PlayerStatus.LEFT) {
            throw new AccessDeniedException("You are no longer in this game");
        }
        if (round.getDjPlayer().getId().equals(player.getId())) {
            throw new AccessDeniedException("The DJ cannot submit an artist/title guess");
        }
        if (round.getStatus() == RoundStatus.SCORED) {
            throw new ConflictException("This round has already been scored");
        }
        boolean hasArtistGuess = isNonBlank(request.guessedArtist());
        boolean hasTitleGuess = isNonBlank(request.guessedTitle());
        if (!hasArtistGuess && !hasTitleGuess) {
            throw new IllegalArgumentException("A guess needs an artist or a title");
        }
        if (exceedsGuessLength(request.guessedArtist()) || exceedsGuessLength(request.guessedTitle())) {
            throw new IllegalArgumentException(
                    "A guess can be at most " + TitleArtistGuessRequest.MAX_GUESS_LENGTH + " characters");
        }

        List<Guess> earlierGuessesThisRound = playerGuesses(round, player);
        GuessStateDTO stateBefore = guessState(round, earlierGuessesThisRound, player);
        if (hasTitleGuess && stateBefore.titleGuessed()) {
            throw new ConflictException("The title was already guessed this round");
        }
        if (hasArtistGuess && stateBefore.artistGuessingClosed()) {
            throw new ConflictException("Artist guessing is closed for this round");
        }

        List<String> artistNames = songArtistNames(round.getSong());
        Set<String> alreadyGuessedArtists = correctlyGuessedArtists(earlierGuessesThisRound, artistNames);
        List<String> matchingArtists = hasArtistGuess
                ? artistNames.stream().filter(artistName -> GuessMatcher.matches(request.guessedArtist(), artistName)).toList()
                : List.of();
        boolean isArtistCorrect = matchingArtists.stream().anyMatch(artistName -> !alreadyGuessedArtists.contains(artistName));
        if (!matchingArtists.isEmpty() && !isArtistCorrect) {
            throw new ConflictException("That artist was already guessed this round");
        }
        boolean isTitleCorrect = hasTitleGuess && GuessMatcher.matchesTitle(request.guessedTitle(), round.getSong().getTitle());

        Guess guess = new Guess();
        guess.setRound(round);
        guess.setPlayer(player);
        guess.setGuessedArtist(hasArtistGuess ? request.guessedArtist() : null);
        guess.setGuessedTitle(hasTitleGuess ? request.guessedTitle() : null);
        guess.setArtistCorrect(isArtistCorrect);
        guess.setTitleCorrect(isTitleCorrect);
        guess.setCreatedAt(GameSessionTime.now());

        if (isArtistCorrect) {
            player.setTotalArtistsGuessed(player.getTotalArtistsGuessed() + 1);
        }
        if (isTitleCorrect) {
            player.setTotalTitlesGuessed(player.getTotalTitlesGuessed() + 1);
        }

        List<Guess> guessesAfter = new ArrayList<>(earlierGuessesThisRound);
        guessesAfter.add(guess);
        GuessStateDTO stateAfter = guessState(round, guessesAfter, player);
        boolean tokenAwarded = stateAfter.tokenEarned() && !stateBefore.tokenEarned();
        if (tokenAwarded) {
            player.setTokenCount(player.getTokenCount() + 1);
        }

        round.getGuesses().add(guess);
        guessRepository.save(guess);
        playerRepository.save(player);

        eventPublisher.publishEvent(new GuessResultEvent(player.getUser().getUsername(), sessionId,
                new GuessResultDTO(round.getId(), isArtistCorrect, isTitleCorrect, tokenAwarded, stateAfter)));
        if (isArtistCorrect || isTitleCorrect) {
            eventPublisher.publishEvent(new SessionBroadcastEvent(SessionEventType.GUESS_CORRECT, sessionId,
                    new CorrectGuessDTO(round.getId(), player.getId(), player.getDisplayName(),
                            isArtistCorrect, isTitleCorrect, player.getTotalArtistsGuessed(),
                            player.getTotalTitlesGuessed(), player.getTokenCount())));
        }
    }

    // Takes back the tallies and the token that guesses on a round earned, for a round that is thrown away.
    public void revertGuessRewards(Round round) {
        for (Guess guess : round.getGuesses()) {
            Player guesser = guess.getPlayer();
            if (guess.isArtistCorrect()) {
                guesser.setTotalArtistsGuessed(guesser.getTotalArtistsGuessed() - 1);
            }
            if (guess.isTitleCorrect()) {
                guesser.setTotalTitlesGuessed(guesser.getTotalTitlesGuessed() - 1);
            }
        }
        Player activePlayer = round.getActivePlayer();
        if (guessState(round, playerGuesses(round, activePlayer), activePlayer).tokenEarned()) {
            activePlayer.setTokenCount(activePlayer.getTokenCount() - 1);
        }
    }

    @Transactional(readOnly = true)
    public GuessStateDTO getGuessState(Long sessionId, Long userId) {
        GameSession session = gameSessionStore.getSession(sessionId);
        Player player = gameSessionStore.findPlayerByUserId(session, userId);
        Round round = gameSessionStore.requireCurrentRound(session);
        return guessState(round, playerGuesses(round, player), player);
    }

    private List<Guess> playerGuesses(Round round, Player player) {
        return round.getGuesses().stream()
                .filter(existing -> existing.getPlayer().getId().equals(player.getId()))
                .sorted(Comparator.comparing(Guess::getCreatedAt))
                .toList();
    }

    private List<String> songArtistNames(Song song) {
        return song.getArtists().stream()
                .sorted(Comparator.comparingInt(SongArtist::getDisplayOrder))
                .map(SongArtist::getName)
                .toList();
    }

    private Set<String> correctlyGuessedArtists(List<Guess> guesses, List<String> artistNames) {
        Set<String> guessedArtists = new LinkedHashSet<>();
        for (Guess guess : guesses) {
            if (!guess.isArtistCorrect()) {
                continue;
            }
            artistNames.stream()
                    .filter(artistName -> !guessedArtists.contains(artistName))
                    .filter(artistName -> GuessMatcher.matches(guess.getGuessedArtist(), artistName))
                    .findFirst()
                    .ifPresent(guessedArtists::add);
        }
        return guessedArtists;
    }

    private GuessStateDTO guessState(Round round, List<Guess> guesses, Player player) {
        List<String> artistNames = songArtistNames(round.getSong());
        int correctArtistCount = correctlyGuessedArtists(guesses, artistNames).size();
        boolean hasWrongArtistGuess = guesses.stream()
                .anyMatch(guess -> isNonBlank(guess.getGuessedArtist()) && !guess.isArtistCorrect());
        boolean titleGuessed = guesses.stream().anyMatch(guess -> isNonBlank(guess.getGuessedTitle()));
        boolean titleCorrect = guesses.stream().anyMatch(Guess::isTitleCorrect);
        boolean isActivePlayer = round.getActivePlayer().getId().equals(player.getId());
        boolean tokenEarned = isActivePlayer && titleCorrect && correctArtistCount >= MINIMUM_CORRECT_ARTISTS_FOR_TOKEN;
        return new GuessStateDTO(
                round.getId(),
                artistNames.size(),
                correctArtistCount,
                hasWrongArtistGuess || correctArtistCount >= artistNames.size(),
                titleGuessed,
                titleCorrect,
                tokenEarned);
    }

    private boolean isNonBlank(String value) {
        return value != null && !value.isBlank();
    }

    private static boolean exceedsGuessLength(String guessText) {
        return guessText != null && guessText.length() > TitleArtistGuessRequest.MAX_GUESS_LENGTH;
    }
}
