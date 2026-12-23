package org.dariusturcu.backend.service;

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
import org.dariusturcu.backend.model.session.SessionStatus;
import org.dariusturcu.backend.model.session.TitleArtistGuessRequest;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.song.SongArtist;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.GuessRepository;
import org.dariusturcu.backend.repository.PlayerRepository;
import org.dariusturcu.backend.websocket.GuessResultEvent;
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

import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SessionGuessServiceTest {

    private static final long SESSION_ID = 1L;
    private static final long ROUND_ID = 2L;
    private static final long ACTIVE_PLAYER_ID = 3L;
    private static final long ACTIVE_USER_ID = 13L;
    private static final long GUESSER_PLAYER_ID = 4L;
    private static final long GUESSER_USER_ID = 14L;
    private static final long DJ_PLAYER_ID = 5L;
    private static final long DJ_USER_ID = 15L;
    private static final String TITLE = "Midnight Song";

    @Mock
    private GameSessionStore gameSessionStore;
    @Mock
    private GuessRepository guessRepository;
    @Mock
    private PlayerRepository playerRepository;
    @Mock
    private ApplicationEventPublisher eventPublisher;

    private SessionGuessService service;
    private GameSession session;
    private Player activePlayer;
    private Player guesser;
    private Player djPlayer;
    private Round round;

    @BeforeEach
    void setUp() {
        service = new SessionGuessService(gameSessionStore, guessRepository, playerRepository, eventPublisher);
        session = new GameSession();
        session.setId(SESSION_ID);
        session.setStatus(SessionStatus.IN_PROGRESS);
        activePlayer = player(session, ACTIVE_PLAYER_ID, ACTIVE_USER_ID, 0);
        guesser = player(session, GUESSER_PLAYER_ID, GUESSER_USER_ID, 1);
        djPlayer = player(session, DJ_PLAYER_ID, DJ_USER_ID, 2);
        round = new Round();
        round.setId(ROUND_ID);
        round.setSession(session);
        round.setActivePlayer(activePlayer);
        round.setDjPlayer(djPlayer);
        round.setSong(song());
        round.setStatus(RoundStatus.COUNTDOWN);
        lenient().when(gameSessionStore.lockAndGetSession(SESSION_ID)).thenReturn(session);
        lenient().when(gameSessionStore.findPlayerByUserId(session, ACTIVE_USER_ID)).thenReturn(activePlayer);
        lenient().when(gameSessionStore.findPlayerByUserId(session, GUESSER_USER_ID)).thenReturn(guesser);
        lenient().when(gameSessionStore.findPlayerByUserId(session, DJ_USER_ID)).thenReturn(djPlayer);
        lenient().when(gameSessionStore.requireCurrentRound(session)).thenReturn(round);
        lenient().when(guessRepository.save(any(Guess.class))).thenAnswer(invocation -> invocation.getArgument(0));
        lenient().when(playerRepository.save(any(Player.class))).thenAnswer(invocation -> invocation.getArgument(0));
    }

    @Test
    void aCorrectArtistGuessUpdatesTalliesAndAnnouncesTheCorrectGuess() {
        service.submitTitleArtistGuess(SESSION_ID, GUESSER_USER_ID,
                new TitleArtistGuessRequest("Main Artist", null));

        List<Guess> guesses = round.getGuesses();
        assertThat(guesses).hasSize(1);
        Guess guess = guesses.getFirst();
        assertThat(guess.isArtistCorrect()).isTrue();
        assertThat(guess.isTitleCorrect()).isFalse();
        assertThat(guesser.getTotalArtistsGuessed()).isEqualTo(1);
        assertThat(guesser.getTotalTitlesGuessed()).isZero();
        assertThat(guesser.getTokenCount()).isZero();
        verify(guessRepository).save(guess);
        verify(playerRepository).save(guesser);

        List<Object> events = capturedEvents();
        GuessResultEvent resultEvent = events.stream()
                .filter(GuessResultEvent.class::isInstance)
                .map(GuessResultEvent.class::cast)
                .findFirst()
                .orElseThrow();
        assertThat(resultEvent.username()).isEqualTo("user-" + GUESSER_USER_ID);
        assertThat(resultEvent.sessionId()).isEqualTo(SESSION_ID);
        GuessResultDTO result = resultEvent.result();
        assertThat(result.roundId()).isEqualTo(ROUND_ID);
        assertThat(result.artistCorrect()).isTrue();
        assertThat(result.titleCorrect()).isFalse();
        assertThat(result.tokenAwarded()).isFalse();
        assertThat(result.state().correctArtistCount()).isEqualTo(1);
        assertThat(result.state().artistCount()).isEqualTo(2);

        SessionBroadcastEvent broadcast = events.stream()
                .filter(SessionBroadcastEvent.class::isInstance)
                .map(SessionBroadcastEvent.class::cast)
                .findFirst()
                .orElseThrow();
        assertThat(broadcast.type()).isEqualTo(SessionEventType.GUESS_CORRECT);
        assertThat(broadcast.payload()).isEqualTo(new CorrectGuessDTO(ROUND_ID, GUESSER_PLAYER_ID,
                "Player " + GUESSER_PLAYER_ID, true, false, 1, 0, 0));
    }

    @Test
    void theActivePlayersCorrectTitleAfterAnArtistEarnsOneToken() {
        addGuess(activePlayer, "Main Artist", null, true, false);
        activePlayer.setTotalArtistsGuessed(1);

        service.submitTitleArtistGuess(SESSION_ID, ACTIVE_USER_ID,
                new TitleArtistGuessRequest(null, TITLE));

        assertThat(activePlayer.getTokenCount()).isEqualTo(1);
        assertThat(activePlayer.getTotalTitlesGuessed()).isEqualTo(1);
        GuessResultEvent event = (GuessResultEvent) capturedEvents().stream()
                .filter(GuessResultEvent.class::isInstance)
                .findFirst()
                .orElseThrow();
        assertThat(event.result().titleCorrect()).isTrue();
        assertThat(event.result().tokenAwarded()).isTrue();
        assertThat(event.result().state().tokenEarned()).isTrue();
        SessionBroadcastEvent broadcast = capturedEvents().stream()
                .filter(SessionBroadcastEvent.class::isInstance)
                .map(SessionBroadcastEvent.class::cast)
                .findFirst()
                .orElseThrow();
        assertThat(broadcast.payload()).isEqualTo(new CorrectGuessDTO(ROUND_ID, ACTIVE_PLAYER_ID,
                "Player " + ACTIVE_PLAYER_ID, false, true, 1, 1, 1));
    }

    @Test
    void aWrongArtistClosesArtistGuessingAndADuplicateGuessIsRefused() {
        service.submitTitleArtistGuess(SESSION_ID, GUESSER_USER_ID,
                new TitleArtistGuessRequest("Wrong Artist", null));

        assertThat(round.getGuesses().getFirst().isArtistCorrect()).isFalse();
        assertThatThrownBy(() -> service.submitTitleArtistGuess(SESSION_ID, GUESSER_USER_ID,
                new TitleArtistGuessRequest("Main Artist", null)))
                .isInstanceOf(ConflictException.class);
    }

    @Test
    void theDjBlankInputOverlongInputAndGuessingAfterScoringAreRefused() {
        assertThatThrownBy(() -> service.submitTitleArtistGuess(SESSION_ID, DJ_USER_ID,
                new TitleArtistGuessRequest("Main Artist", null)))
                .isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> service.submitTitleArtistGuess(SESSION_ID, GUESSER_USER_ID,
                new TitleArtistGuessRequest(" ", null)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.submitTitleArtistGuess(SESSION_ID, GUESSER_USER_ID,
                new TitleArtistGuessRequest("a".repeat(TitleArtistGuessRequest.MAX_GUESS_LENGTH + 1), null)))
                .isInstanceOf(IllegalArgumentException.class);
        round.setStatus(RoundStatus.SCORED);
        assertThatThrownBy(() -> service.submitTitleArtistGuess(SESSION_ID, GUESSER_USER_ID,
                new TitleArtistGuessRequest("Main Artist", null)))
                .isInstanceOf(ConflictException.class);
        verify(eventPublisher, never()).publishEvent(any(Object.class));
    }

    @Test
    void getGuessStateReadsTheCurrentRoundWithoutChangingIt() {
        addGuess(guesser, "Main Artist", null, true, false);
        when(gameSessionStore.getSession(SESSION_ID)).thenReturn(session);

        GuessStateDTO state = service.getGuessState(SESSION_ID, GUESSER_USER_ID);

        assertThat(state.roundId()).isEqualTo(ROUND_ID);
        assertThat(state.artistCount()).isEqualTo(2);
        assertThat(state.correctArtistCount()).isEqualTo(1);
        assertThat(state.artistGuessingClosed()).isFalse();
        assertThat(state.titleGuessed()).isFalse();
        assertThat(state.tokenEarned()).isFalse();
    }

    @Test
    void revertingARoundTakesBackTheTalliesAndTheTokenItsGuessesEarned() {
        addGuess(activePlayer, "Main Artist", null, true, false);
        addGuess(activePlayer, null, TITLE, false, true);
        addGuess(guesser, null, TITLE, false, true);
        activePlayer.setTotalArtistsGuessed(2);
        activePlayer.setTotalTitlesGuessed(1);
        activePlayer.setTokenCount(3);
        guesser.setTotalTitlesGuessed(1);
        guesser.setTokenCount(2);

        service.revertGuessRewards(round);

        assertThat(activePlayer.getTotalArtistsGuessed()).isEqualTo(1);
        assertThat(activePlayer.getTotalTitlesGuessed()).isZero();
        assertThat(activePlayer.getTokenCount()).isEqualTo(2);
        assertThat(guesser.getTotalTitlesGuessed()).isZero();
        assertThat(guesser.getTokenCount()).isEqualTo(2);
    }

    private void addGuess(Player player, String artist, String title, boolean artistCorrect, boolean titleCorrect) {
        Guess guess = new Guess();
        guess.setRound(round);
        guess.setPlayer(player);
        guess.setGuessedArtist(artist);
        guess.setGuessedTitle(title);
        guess.setArtistCorrect(artistCorrect);
        guess.setTitleCorrect(titleCorrect);
        guess.setCreatedAt(Instant.now().minusSeconds(5));
        round.getGuesses().add(guess);
    }

    private List<Object> capturedEvents() {
        ArgumentCaptor<Object> events = ArgumentCaptor.forClass(Object.class);
        verify(eventPublisher, org.mockito.Mockito.atLeastOnce()).publishEvent(events.capture());
        return events.getAllValues();
    }

    private Player player(GameSession gameSession, long playerId, long userId, int turnOrder) {
        User user = new User();
        user.setId(userId);
        user.setUsername("user-" + userId);
        Player player = new Player();
        player.setId(playerId);
        player.setUser(user);
        player.setDisplayName("Player " + playerId);
        player.setTurnOrder(turnOrder);
        player.setStatus(PlayerStatus.ACTIVE);
        gameSession.addPlayer(player);
        return player;
    }

    private Song song() {
        Song song = new Song();
        song.setTitle(TITLE);
        song.setReleaseYear(1999);
        SongArtist mainArtist = new SongArtist();
        mainArtist.setName("Main Artist");
        mainArtist.setDisplayOrder(0);
        mainArtist.setSong(song);
        SongArtist featuredArtist = new SongArtist();
        featuredArtist.setName("Featured Artist");
        featuredArtist.setDisplayOrder(1);
        featuredArtist.setSong(song);
        song.getArtists().addAll(List.of(mainArtist, featuredArtist));
        return song;
    }
}
