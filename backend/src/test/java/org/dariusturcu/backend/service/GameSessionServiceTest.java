package org.dariusturcu.backend.service;

import org.dariusturcu.backend.model.group.DjMode;
import org.dariusturcu.backend.model.group.Group;
import org.dariusturcu.backend.model.group.Member;
import org.dariusturcu.backend.model.mapper.SessionMapper;
import org.dariusturcu.backend.model.session.Bet;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.GenerateDifficultySetRequest;
import org.dariusturcu.backend.model.session.GeneratedSongPreviewDTO;
import org.dariusturcu.backend.model.session.PlaceCardRequest;
import org.dariusturcu.backend.model.session.PlacementPreviewDTO;
import org.dariusturcu.backend.model.session.PlacementPreviewPhase;
import org.dariusturcu.backend.model.session.PlacementPreviewRequest;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.PlayerCard;
import org.dariusturcu.backend.model.session.PlayerStatus;
import org.dariusturcu.backend.model.session.CorrectGuessDTO;
import org.dariusturcu.backend.model.session.GuessResultDTO;
import org.dariusturcu.backend.model.session.GuessStateDTO;
import org.dariusturcu.backend.model.session.LeaderboardEntryDTO;
import org.dariusturcu.backend.model.session.PlayerDTO;
import org.dariusturcu.backend.model.session.PlayerResultDTO;
import org.dariusturcu.backend.websocket.GuessResultEvent;
import org.dariusturcu.backend.model.session.Round;
import org.dariusturcu.backend.model.session.SessionResultsDTO;
import org.dariusturcu.backend.model.session.RoundStatus;
import org.dariusturcu.backend.model.session.RoundTiming;
import org.dariusturcu.backend.model.session.SessionStatus;
import org.dariusturcu.backend.model.session.StartCustomSessionRequest;
import org.dariusturcu.backend.model.session.StartSessionWithSongsRequest;
import org.dariusturcu.backend.model.session.TitleArtistGuessRequest;
import org.dariusturcu.backend.model.song.ArtistRole;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.song.SongArtist;
import org.dariusturcu.backend.model.playlist.Playlist;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.difficulty.DifficultyTier;
import org.dariusturcu.backend.difficulty.DifficultyTunedSongSelector;
import org.dariusturcu.backend.difficulty.ScoredSong;
import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.repository.BetRepository;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.dariusturcu.backend.repository.GroupRepository;
import org.dariusturcu.backend.repository.GuessRepository;
import org.dariusturcu.backend.repository.PlayerRepository;
import org.dariusturcu.backend.repository.PlaylistRepository;
import org.dariusturcu.backend.repository.RoundRepository;
import org.dariusturcu.backend.repository.SongRepository;
import org.dariusturcu.backend.repository.StoredSessionResultsRepository;
import org.dariusturcu.backend.security.UserPrincipal;
import org.dariusturcu.backend.websocket.SessionBroadcastEvent;
import org.dariusturcu.backend.websocket.SessionEventType;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.ArgumentCaptor;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.server.ResponseStatusException;

import tools.jackson.databind.json.JsonMapper;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Random;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class GameSessionServiceTest {

    @Mock
    private GameSessionRepository gameSessionRepository;
    @Mock
    private PlayerRepository playerRepository;
    @Mock
    private RoundRepository roundRepository;
    @Mock
    private GuessRepository guessRepository;
    @Mock
    private BetRepository betRepository;
    @Mock
    private GroupRepository groupRepository;
    @Mock
    private SongRepository songRepository;
    @Mock
    private GroupService groupService;
    @Mock
    private GroupSessionStateService groupSessionStateService;
    @Mock
    private DifficultyTunedSongSelector difficultySelector;
    @Mock
    private PlaylistRepository playlistRepository;
    @Mock
    private PlaylistAccessService playlistAccessService;
    @Mock
    private PlaylistExpansionService playlistExpansionService;
    @Mock
    private ApplicationEventPublisher eventPublisher;

    @Mock
    private StoredSessionResultsRepository storedSessionResultsRepository;
    private SessionResultsStore resultsStore;

    private static final Long GROUP_ID = 10L;
    private static final long FIRST_GENERATED_PLAYER_ID = 5_000L;
    private static final Long ADMIN_ID = 1L;
    private static final Long OTHER_ID = 2L;
    private static final Long CUSTOM_PLAYLIST_ID = 21L;
    private static final String PASTED_PLAYLIST_LINK = "https://youtube.com/playlist?list=abc123";
    private static final int STARTABLE_POOL_SIZE = 10;
    private static final int PREPARED_POOL_SIZE = 30;
    private static final long DISCONNECTED_USER_ID = 3L;
    private static final long FIRST_CATALOG_SONG_ID = 11L;
    private static final long DUPLICATE_CATALOG_SONG_ID = 99L;
    private static final long SHUFFLE_SEED = 42L;
    private static final Duration AUTO_ABANDON_DELAY = RoundTiming.AUTO_ABANDON_DELAY;

    // Built in setUp after Mockito injects betRepository into SessionMapper.
    private SessionMapper sessionMapper;
    private PlacementPreviewGate placementPreviewGate;
    private PlacementPreviewService placementPreviewService;
    private GameSessionService gameSessionService;
    private final Map<Long, Song> songsById = new HashMap<>();
    private long nextGeneratedPlayerId = FIRST_GENERATED_PLAYER_ID;
    private GameSession queueOwner;

    @BeforeEach
    void setUp() {
        sessionMapper = new SessionMapper(betRepository);
        placementPreviewGate = new PlacementPreviewGate();
        resultsStore = new SessionResultsStore(storedSessionResultsRepository, JsonMapper.builder().build());
        GameSessionStore gameSessionStore = new GameSessionStore(
                gameSessionRepository, playerRepository, roundRepository, eventPublisher, sessionMapper,
                placementPreviewGate);
        SessionLifecycleService sessionLifecycleService = new SessionLifecycleService(
                gameSessionStore, gameSessionRepository, playerRepository, roundRepository, resultsStore,
                eventPublisher, groupSessionStateService);
        SessionAudioPauseService sessionAudioPauseService = new SessionAudioPauseService(
                gameSessionStore, gameSessionRepository, roundRepository, playerRepository, new RemotePlayModePolicy());
        GameSessionRoundEngine gameSessionRoundEngine = new GameSessionRoundEngine(
                gameSessionRepository, playerRepository, roundRepository, betRepository, songRepository,
                gameSessionStore, sessionAudioPauseService, sessionLifecycleService, eventPublisher);
        SessionGuessService sessionGuessService = new SessionGuessService(
                gameSessionStore, guessRepository, playerRepository, eventPublisher);
        GameSessionQueryService gameSessionQueryService = new GameSessionQueryService(
                gameSessionStore, gameSessionRepository, sessionMapper);
        placementPreviewService = new PlacementPreviewService(
                gameSessionQueryService, placementPreviewGate, eventPublisher);
        SessionPresenceService sessionPresenceService = new SessionPresenceService(
                gameSessionStore, gameSessionRepository, playerRepository, roundRepository,
                gameSessionRoundEngine, sessionLifecycleService, sessionAudioPauseService, groupService);
        SessionStartService sessionStartService = new SessionStartService(
                gameSessionRepository, groupRepository, songRepository, playlistRepository,
                playlistAccessService, playlistExpansionService, difficultySelector,
                new GameSongList(new Random(SHUFFLE_SEED)), gameSessionRoundEngine, groupSessionStateService,
                AdmissionGuards.unlimited(gameSessionRepository));
        gameSessionService = new GameSessionService(
                sessionStartService, gameSessionRoundEngine, sessionPresenceService, sessionAudioPauseService,
                sessionGuessService, gameSessionQueryService, placementPreviewService, sessionLifecycleService);

        lenient().doAnswer(invocation -> {
            Object event = invocation.getArgument(0);
            if (event instanceof SessionBroadcastEvent broadcastEvent) {
                placementPreviewGate.onSessionBroadcastEvent(broadcastEvent);
            }
            return null;
        }).when(eventPublisher).publishEvent(any(Object.class));

        lenient().when(gameSessionRepository.save(any(GameSession.class))).thenAnswer(invocation -> {
            GameSession savedSession = invocation.getArgument(0);
            assignMissingPlayerIds(savedSession);
            queueOwner = savedSession;
            return savedSession;
        });
        lenient().when(gameSessionRepository.findQueuedSongId(any(), anyInt())).thenAnswer(invocation -> {
            int queuePosition = invocation.getArgument(1);
            return queueOwner.getSongQueue().stream().skip(queuePosition).findFirst();
        });
        lenient().when(playerRepository.save(any(Player.class))).thenAnswer(invocation -> invocation.getArgument(0));
        lenient().when(roundRepository.save(any(Round.class))).thenAnswer(invocation -> invocation.getArgument(0));
        lenient().when(songRepository.findById(anyLong()))
                .thenAnswer(invocation -> Optional.ofNullable(songsById.get((Long) invocation.getArgument(0))));
        lenient().when(betRepository.findPlayerIdsByRoundId(anyLong())).thenReturn(Set.of());
        lenient().when(betRepository.findByRoundId(anyLong())).thenReturn(List.of());
    }

    private Song song(long id, String title, int year, SongArtist... artists) {
        Song song = new Song();
        song.setId(id);
        song.setTitle(title);
        song.setReleaseYear(year);
        for (SongArtist artist : artists) {
            artist.setSong(song);
        }
        song.getArtists().addAll(List.of(artists));
        songsById.put(id, song);
        return song;
    }

    private SongArtist artist(String name, ArtistRole role, int displayOrder) {
        SongArtist songArtist = new SongArtist();
        songArtist.setName(name);
        songArtist.setRole(role);
        songArtist.setDisplayOrder(displayOrder);
        return songArtist;
    }

    // Saving assigns database ids, which the session snapshot of a round event reads.
    private void assignMissingPlayerIds(GameSession savedSession) {
        for (Player savedPlayer : savedSession.getPlayers()) {
            if (savedPlayer.getId() == null) {
                savedPlayer.setId(nextGeneratedPlayerId++);
            }
        }
    }

    private Player player(GameSession session, long id, int turnOrder, PlayerStatus status) {
        Player player = new Player();
        player.setId(id);
        player.setSession(session);
        User user = new User();
        user.setId(id);
        user.setUsername("user-" + id);
        player.setUser(user);
        player.setDisplayName("player-" + id);
        player.setTurnOrder(turnOrder);
        player.setTokenCount(0);
        player.setStatus(status);
        player.setConnected(true);
        player.setTotalArtistsGuessed(0);
        player.setTotalTitlesGuessed(0);
        player.setTimeline(new ArrayList<>());
        session.getPlayers().add(player);
        return player;
    }

    private PlayerCard anchorCard(Player player, Song song) {
        PlayerCard card = PlayerCard.of(song);
        player.addCard(card);
        return card;
    }

    // Stubs BetRepository directly because scoreRoundEffect queries it instead of Round.bets.
    private Bet bet(Round round, Player bettor, int position) {
        Bet placedBet = new Bet();
        placedBet.setRound(round);
        placedBet.setPlayer(bettor);
        placedBet.setPosition(position);
        placedBet.setPlacedAt(Instant.now());
        round.getBets().add(placedBet);
        lenient().when(betRepository.findByRoundId(round.getId())).thenAnswer(invocation -> round.getBets());
        return placedBet;
    }

    private GameSession session(DjMode djMode, int winConditionCardCount) {
        GameSession session = new GameSession();
        session.setId(1L);
        session.setGroupId(50L);
        session.setStatus(SessionStatus.IN_PROGRESS);
        session.setDjMode(djMode);
        session.setWinConditionCardCount(winConditionCardCount);
        session.setCurrentRoundNumber(1);
        session.setCreatedAt(Instant.now());
        session.setPlayers(new ArrayList<>());
        session.setSongQueue(new ArrayList<>(List.of(900L, 901L, 902L)));
        song(900, "Filler Song One", 2000);
        song(901, "Filler Song Two", 2001);
        song(902, "Filler Song Three", 2002);
        queueOwner = session;
        lenient().when(gameSessionRepository.findById(1L)).thenReturn(Optional.of(session));
        lenient().when(roundRepository.findBySessionOrderByRoundNumberAsc(session)).thenReturn(new ArrayList<>());
        return session;
    }

    private Round round(GameSession session, long id, int roundNumber, Player activePlayer, Player djPlayer, Song song) {
        Round round = new Round();
        round.setId(id);
        round.setSession(session);
        round.setRoundNumber(roundNumber);
        round.setActivePlayer(activePlayer);
        round.setDjPlayer(djPlayer);
        round.setSong(song);
        round.setStatus(RoundStatus.AWAITING_PLACEMENT);
        round.setGuesses(new ArrayList<>());
        lenient().when(roundRepository.findById(id)).thenReturn(Optional.of(round));
        lenient().when(roundRepository.findTopBySessionOrderByRoundNumberDesc(session)).thenReturn(Optional.of(round));
        return round;
    }

    @Test
    void correctPlacementKeepsTheCardEvenOnATiedReleaseYear() {
        GameSession session = session(DjMode.ROTATING, 2);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Song tiedYearAnchor = song(100, "Anchor", 1999);
        anchorCard(active, tiedYearAnchor);
        Song tiedYearRoundSong = song(101, "Round Song", 1999);
        Round round = round(session, 10L, 1, active, dj, tiedYearRoundSong);

        gameSessionService.lockInPlacement(session.getId(), active.getUser().getId(), new PlaceCardRequest(1));

        assertThat(round.getPlacementCorrect()).isTrue();
    }

    @Test
    void correctPlacementAwardsTheCardToTheActivePlayerAndEveryBetIsLostRegardless() {
        GameSession session = session(DjMode.ROTATING, 2);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player bettor = player(session, 3L, 2, PlayerStatus.ACTIVE);
        anchorCard(active, song(100, "Active Anchor", 1990));
        anchorCard(bettor, song(101, "Bettor Anchor", 1990));
        anchorCard(dj, song(102, "DJ Anchor", 1990));
        Song roundSong = song(200, "Round Song", 2000);
        Round round = round(session, 10L, 1, active, dj, roundSong);
        round.setPlacementCorrect(true);
        round.setPlacedPosition(1);
        bet(round, bettor, 0);
        bettor.setTokenCount(0);

        gameSessionService.scoreRoundEffect(round.getId());

        assertThat(active.getTimeline()).hasSize(2);
        assertThat(bettor.getTimeline()).hasSize(1);
        assertThat(bettor.getTokenCount()).isZero();
        verify(groupSessionStateService, never()).recordGameSessionEnded(anyLong());
    }

    @Test
    void wrongPlacementWithABetOnTheObjectivelyCorrectGapGivesTheCardToThatBettorsOwnTimeline() {
        GameSession session = session(DjMode.ROTATING, 2);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player bettor = player(session, 3L, 2, PlayerStatus.ACTIVE);
        anchorCard(active, song(100, "Active Anchor", 1990));
        anchorCard(bettor, song(101, "Bettor Anchor", 1995));
        anchorCard(dj, song(102, "DJ Anchor", 1990));
        Song roundSong = song(200, "Round Song", 2000);
        Round round = round(session, 10L, 1, active, dj, roundSong);
        round.setPlacementCorrect(false);
        round.setPlacedPosition(0);
        bet(round, bettor, 1);

        gameSessionService.scoreRoundEffect(round.getId());

        assertThat(active.getTimeline()).hasSize(1);
        assertThat(bettor.getTimeline()).hasSize(2);
        assertThat(bettor.getTimeline().get(1).getReleaseYear()).isEqualTo(2000);
        verify(groupSessionStateService, never()).recordGameSessionEnded(anyLong());
    }

    @Test
    void wrongPlacementWithNoBetOnTheCorrectGapDiscardsTheCard() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player bettor = player(session, 3L, 2, PlayerStatus.ACTIVE);
        anchorCard(active, song(100, "Active Anchor One", 1980));
        anchorCard(active, song(103, "Active Anchor Two", 2010));
        anchorCard(bettor, song(101, "Bettor Anchor", 1990));
        anchorCard(dj, song(102, "DJ Anchor", 1990));
        Song roundSong = song(200, "Round Song", 2000);
        Round round = round(session, 10L, 1, active, dj, roundSong);
        round.setPlacementCorrect(false);
        round.setPlacedPosition(0);
        bet(round, bettor, 2);

        gameSessionService.scoreRoundEffect(round.getId());

        assertThat(active.getTimeline()).hasSize(2);
        assertThat(bettor.getTimeline()).hasSize(1);
    }

    @Test
    void wrongPlacementWithNoBetsAtAllDiscardsTheCard() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        anchorCard(active, song(100, "Active Anchor", 1990));
        anchorCard(dj, song(101, "DJ Anchor", 1990));
        Song roundSong = song(200, "Round Song", 2000);
        Round round = round(session, 10L, 1, active, dj, roundSong);
        round.setPlacementCorrect(false);
        round.setPlacedPosition(0);

        gameSessionService.scoreRoundEffect(round.getId());

        assertThat(active.getTimeline()).hasSize(1);
        assertThat(dj.getTimeline()).hasSize(1);
        verify(groupSessionStateService, never()).recordGameSessionEnded(anyLong());
    }

    @Test
    void wrongPlacementWithSeveralBetsOnlyTheObjectivelyCorrectBettorWinsTheCard() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player correctBettor = player(session, 3L, 2, PlayerStatus.ACTIVE);
        Player wrongBettor = player(session, 4L, 3, PlayerStatus.ACTIVE);
        anchorCard(active, song(100, "Active Anchor One", 1980));
        anchorCard(active, song(103, "Active Anchor Two", 2010));
        anchorCard(correctBettor, song(101, "Correct Bettor Anchor", 1995));
        anchorCard(wrongBettor, song(104, "Wrong Bettor Anchor", 1970));
        anchorCard(dj, song(102, "DJ Anchor", 1990));
        Song roundSong = song(200, "Round Song", 2000);
        Round round = round(session, 10L, 1, active, dj, roundSong);
        round.setPlacementCorrect(false);
        round.setPlacedPosition(0);
        bet(round, correctBettor, 1);
        bet(round, wrongBettor, 2);

        gameSessionService.scoreRoundEffect(round.getId());

        assertThat(active.getTimeline()).hasSize(2);
        assertThat(correctBettor.getTimeline()).hasSize(2);
        assertThat(correctBettor.getTimeline().get(1).getReleaseYear()).isEqualTo(2000);
        assertThat(wrongBettor.getTimeline()).hasSize(1);
    }

    @Test
    void whenEqualYearsMakeSeveralGapsCorrectTheEarliestAcceptedBetWins() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player laterBettor = player(session, 3L, 2, PlayerStatus.ACTIVE);
        Player earlierBettor = player(session, 4L, 3, PlayerStatus.ACTIVE);
        anchorCard(active, song(100, "Active Anchor One", 1990));
        anchorCard(active, song(101, "Active Anchor Two", 2000));
        anchorCard(active, song(102, "Active Anchor Three", 2010));
        anchorCard(laterBettor, song(103, "Later Bettor Anchor", 1980));
        anchorCard(earlierBettor, song(104, "Earlier Bettor Anchor", 1980));
        Round round = round(session, 10L, 1, active, dj, song(200, "Round Song", 2000));
        round.setPlacementCorrect(false);
        round.setPlacedPosition(0);
        // Repository returns bets out of chronological order to verify earliest timestamp wins.
        Instant earlierPlacedAt = Instant.now().minusSeconds(5);
        bet(round, laterBettor, 1).setPlacedAt(earlierPlacedAt.plusSeconds(2));
        bet(round, earlierBettor, 2).setPlacedAt(earlierPlacedAt);

        gameSessionService.scoreRoundEffect(round.getId());

        assertThat(earlierBettor.getTimeline()).hasSize(2);
        assertThat(laterBettor.getTimeline()).hasSize(1);
    }

    @Test
    void placingABetAtAValidGapInsertsItAndDeductsAToken() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player bettor = player(session, 3L, 2, PlayerStatus.ACTIVE);
        anchorCard(active, song(100, "Active Anchor", 1990));
        bettor.setTokenCount(1);
        Song roundSong = song(200, "Round Song", 2000);
        Round round = round(session, 10L, 1, active, dj, roundSong);
        round.setStatus(RoundStatus.BETTING);
        round.setPlacedPosition(1);

        boolean accepted = gameSessionService.placeBet(session.getId(), bettor.getUser().getId(), 0);

        assertThat(accepted).isTrue();
        verify(betRepository).insertBet(eq(round.getId()), eq(bettor.getId()), eq(0), any());
        verify(playerRepository).deductToken(bettor.getId());
    }

    @Test
    void twoEligiblePlayersCanBetOnDifferentGapsInTheSameRound() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player bettorOne = player(session, 3L, 2, PlayerStatus.ACTIVE);
        Player bettorTwo = player(session, 4L, 3, PlayerStatus.ACTIVE);
        anchorCard(active, song(100, "Active Anchor One", 1980));
        anchorCard(active, song(103, "Active Anchor Two", 2010));
        bettorOne.setTokenCount(1);
        bettorTwo.setTokenCount(1);
        Song roundSong = song(200, "Round Song", 2000);
        Round round = round(session, 10L, 1, active, dj, roundSong);
        round.setStatus(RoundStatus.BETTING);
        round.setPlacedPosition(1);

        boolean bettorOneAccepted = gameSessionService.placeBet(session.getId(), bettorOne.getUser().getId(), 0);
        boolean bettorTwoAccepted = gameSessionService.placeBet(session.getId(), bettorTwo.getUser().getId(), 2);

        assertThat(bettorOneAccepted).isTrue();
        assertThat(bettorTwoAccepted).isTrue();
        verify(betRepository).insertBet(eq(round.getId()), eq(bettorOne.getId()), eq(0), any());
        verify(betRepository).insertBet(eq(round.getId()), eq(bettorTwo.getId()), eq(2), any());
        verify(playerRepository).deductToken(bettorOne.getId());
        verify(playerRepository).deductToken(bettorTwo.getId());
    }

    @Test
    void twoEligiblePlayersBettingOnTheSameGapOnlyOneSucceedsAndTheLoserKeepsTheirToken() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player bettorOne = player(session, 3L, 2, PlayerStatus.ACTIVE);
        Player bettorTwo = player(session, 4L, 3, PlayerStatus.ACTIVE);
        anchorCard(active, song(100, "Active Anchor", 1990));
        bettorOne.setTokenCount(1);
        bettorTwo.setTokenCount(1);
        Song roundSong = song(200, "Round Song", 2000);
        Round round = round(session, 10L, 1, active, dj, roundSong);
        round.setStatus(RoundStatus.BETTING);
        round.setPlacedPosition(1);
        // Simulates unique constraint conflict on (round_id, position).
        lenient().doThrow(new DataIntegrityViolationException("duplicate key value violates unique constraint"))
                .when(betRepository).insertBet(eq(round.getId()), eq(bettorTwo.getId()), eq(0), any());

        boolean bettorOneAccepted = gameSessionService.placeBet(session.getId(), bettorOne.getUser().getId(), 0);
        boolean bettorTwoAccepted = gameSessionService.placeBet(session.getId(), bettorTwo.getUser().getId(), 0);

        assertThat(bettorOneAccepted).isTrue();
        assertThat(bettorTwoAccepted).isFalse();
        verify(playerRepository).deductToken(bettorOne.getId());
        verify(playerRepository, never()).deductToken(bettorTwo.getId());
    }

    @Test
    void bettingOnTheGapTheActivePlayerAlreadyLockedInIsRejected() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player bettor = player(session, 3L, 2, PlayerStatus.ACTIVE);
        anchorCard(active, song(100, "Active Anchor", 1990));
        bettor.setTokenCount(1);
        Song roundSong = song(200, "Round Song", 2000);
        Round round = round(session, 10L, 1, active, dj, roundSong);
        round.setStatus(RoundStatus.BETTING);
        round.setPlacedPosition(1);

        org.assertj.core.api.Assertions.assertThatThrownBy(() ->
                gameSessionService.placeBet(session.getId(), bettor.getUser().getId(), 1))
                .isInstanceOf(IllegalArgumentException.class);

        verify(betRepository, never()).insertBet(anyLong(), anyLong(), anyInt(), any());
    }

    @Test
    void aPlayerCannotBetTwiceInTheSameRound() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player bettor = player(session, 3L, 2, PlayerStatus.ACTIVE);
        anchorCard(active, song(100, "Active Anchor", 1990));
        bettor.setTokenCount(1);
        Song roundSong = song(200, "Round Song", 2000);
        Round round = round(session, 10L, 1, active, dj, roundSong);
        round.setStatus(RoundStatus.BETTING);
        round.setPlacedPosition(1);
        lenient().when(betRepository.findPlayerIdsByRoundId(round.getId())).thenReturn(Set.of(bettor.getId()));

        org.assertj.core.api.Assertions.assertThatThrownBy(() ->
                gameSessionService.placeBet(session.getId(), bettor.getUser().getId(), 0))
                .isInstanceOf(AccessDeniedException.class);

        verify(betRepository, never()).insertBet(anyLong(), anyLong(), anyInt(), any());
    }

    @Test
    void placingABetAtAnOutOfRangeGapForTheActivePlayersTimelineIsRejected() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player bettor = player(session, 3L, 2, PlayerStatus.ACTIVE);
        anchorCard(active, song(100, "Active Anchor", 1990));
        bettor.setTokenCount(1);
        Song roundSong = song(200, "Round Song", 2000);
        Round round = round(session, 10L, 1, active, dj, roundSong);
        round.setStatus(RoundStatus.BETTING);
        round.setPlacedPosition(1);

        org.assertj.core.api.Assertions.assertThatThrownBy(() ->
                gameSessionService.placeBet(session.getId(), bettor.getUser().getId(), 2))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void aNonActivePlayersGuessUpdatesTalliesWithoutTouchingTokensOrPlacement() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player bystander = player(session, 3L, 2, PlayerStatus.ACTIVE);
        Song roundSong = song(200, "Bohemian Rhapsody",
                1975, artist("Queen", ArtistRole.MAIN, 0));
        Round round = round(session, 10L, 1, active, dj, roundSong);

        gameSessionService.submitTitleArtistGuess(session.getId(), bystander.getUser().getId(),
                new TitleArtistGuessRequest("Queen", "Bohemian Rhapsody"));

        assertThat(bystander.getTotalArtistsGuessed()).isEqualTo(1);
        assertThat(bystander.getTotalTitlesGuessed()).isEqualTo(1);
        assertThat(bystander.getTokenCount()).isZero();
        assertThat(round.getPlacedPosition()).isNull();
    }

    @Test
    void aFeaturedArtistCorrectNameCountsTheSameAsAMainArtistName() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Song roundSong = song(200, "Under Pressure", 1981,
                artist("Queen", ArtistRole.MAIN, 0),
                artist("David Bowie", ArtistRole.FEATURED, 1));
        round(session, 10L, 1, active, dj, roundSong);

        gameSessionService.submitTitleArtistGuess(session.getId(), active.getUser().getId(),
                new TitleArtistGuessRequest("David Bowie", "Under Pressure"));

        assertThat(active.getTotalArtistsGuessed()).isEqualTo(1);
        assertThat(active.getTotalTitlesGuessed()).isEqualTo(1);
        assertThat(active.getTokenCount()).isEqualTo(1);
    }

    @Test
    void theDjCannotSubmitAnArtistTitleGuess() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Song roundSong = song(200, "Song", 2000, artist("Artist", ArtistRole.MAIN, 0));
        round(session, 10L, 1, active, dj, roundSong);

        org.assertj.core.api.Assertions.assertThatThrownBy(() ->
                gameSessionService.submitTitleArtistGuess(session.getId(), dj.getUser().getId(),
                        new TitleArtistGuessRequest("Artist", "Song")))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void fixedDjModeNeverRotatesTheDesignatedDjIntoTheActivePlayerRole() {
        GameSession session = session(DjMode.FIXED, 10);
        Player fixedDj = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player playerB = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player playerC = player(session, 3L, 2, PlayerStatus.ACTIVE);
        session.setFixedDjPlayerId(fixedDj.getId());
        lenient().when(playerRepository.findById(fixedDj.getId())).thenReturn(Optional.of(fixedDj));
        anchorCard(fixedDj, song(100, "Anchor A", 1990));
        anchorCard(playerB, song(101, "Anchor B", 1990));
        anchorCard(playerC, song(102, "Anchor C", 1990));
        Song roundSong = song(200, "Round Song", 2000);
        Round round = round(session, 10L, 1, playerB, fixedDj, roundSong);
        round.setPlacementCorrect(false);

        gameSessionService.scoreRoundEffect(round.getId());
        advanceAfterRevealHold(round);

        org.mockito.ArgumentCaptor<Round> captor = org.mockito.ArgumentCaptor.forClass(Round.class);
        verify(roundRepository, org.mockito.Mockito.atLeastOnce()).save(captor.capture());
        Round nextRound = captor.getAllValues().stream()
                .filter(candidate -> candidate.getRoundNumber() == 2)
                .findFirst().orElseThrow();

        assertThat(nextRound.getActivePlayer().getId()).isEqualTo(playerC.getId());
        assertThat(nextRound.getDjPlayer().getId()).isEqualTo(fixedDj.getId());
    }

    @Test
    void rotatingDjModeAssignsTheNextPlayerUpAsDj() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player playerA = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player playerB = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player playerC = player(session, 3L, 2, PlayerStatus.ACTIVE);
        anchorCard(playerA, song(100, "Anchor A", 1990));
        anchorCard(playerB, song(101, "Anchor B", 1990));
        anchorCard(playerC, song(102, "Anchor C", 1990));
        Song roundSong = song(200, "Round Song", 2000);
        Round round = round(session, 10L, 1, playerA, playerB, roundSong);
        round.setPlacementCorrect(false);

        gameSessionService.scoreRoundEffect(round.getId());
        advanceAfterRevealHold(round);

        org.mockito.ArgumentCaptor<Round> captor = org.mockito.ArgumentCaptor.forClass(Round.class);
        verify(roundRepository, org.mockito.Mockito.atLeastOnce()).save(captor.capture());
        Round nextRound = captor.getAllValues().stream()
                .filter(candidate -> candidate.getRoundNumber() == 2)
                .findFirst().orElseThrow();

        assertThat(nextRound.getActivePlayer().getId()).isEqualTo(playerB.getId());
        assertThat(nextRound.getDjPlayer().getId()).isEqualTo(playerC.getId());
    }

    @Test
    void rotatingDjModeWithTwoPlayersSwapsTheActivePlayerAndTheDjEveryTurn() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player owner = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player friend = player(session, 2L, 1, PlayerStatus.ACTIVE);

        Round secondTurn = nextRoundAfter(session, 10L, owner, friend);
        assertThat(secondTurn.getActivePlayer().getId()).isEqualTo(friend.getId());
        assertThat(secondTurn.getDjPlayer().getId()).isEqualTo(owner.getId());

        Round thirdTurn = nextRoundAfter(session, 11L, friend, owner);
        assertThat(thirdTurn.getActivePlayer().getId()).isEqualTo(owner.getId());
        assertThat(thirdTurn.getDjPlayer().getId()).isEqualTo(friend.getId());
    }

    @Test
    void rotatingDjModeWithTwoPlayersStillHandsTheDjRoleToAPlayerWhoCannotShareAudio() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player owner = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player friend = player(session, 2L, 1, PlayerStatus.ACTIVE);
        friend.setCanDj(false);

        Round nextTurn = nextRoundAfter(session, 10L, friend, owner);

        assertThat(nextTurn.getActivePlayer().getId()).isEqualTo(owner.getId());
        assertThat(nextTurn.getDjPlayer().getId()).isEqualTo(friend.getId());
    }

    @Test
    void fixedDjModeWithTwoPlayersKeepsTheSameDjAndActivePlayerEveryTurn() {
        GameSession session = session(DjMode.FIXED, 10);
        Player owner = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player friend = player(session, 2L, 1, PlayerStatus.ACTIVE);
        session.setFixedDjPlayerId(owner.getId());
        lenient().when(playerRepository.findById(owner.getId())).thenReturn(Optional.of(owner));

        Round nextTurn = nextRoundAfter(session, 10L, friend, owner);

        assertThat(nextTurn.getActivePlayer().getId()).isEqualTo(friend.getId());
        assertThat(nextTurn.getDjPlayer().getId()).isEqualTo(owner.getId());
    }

    private Round nextRoundAfter(GameSession session, long finishedRoundId, Player activePlayer, Player djPlayer) {
        session.getPlayers().forEach(player -> player.setTimeline(new ArrayList<>()));
        session.getPlayers().forEach(player -> anchorCard(player, song(100 + player.getId(), "Anchor " + player.getId(), 1990)));
        Round finishedRound = round(session, finishedRoundId, (int) finishedRoundId, activePlayer, djPlayer,
                song(200 + finishedRoundId, "Round Song " + finishedRoundId, 2000));
        finishedRound.setPlacementCorrect(false);
        org.mockito.Mockito.clearInvocations(roundRepository);

        gameSessionService.scoreRoundEffect(finishedRound.getId());
        advanceAfterRevealHold(finishedRound);

        org.mockito.ArgumentCaptor<Round> captor = org.mockito.ArgumentCaptor.forClass(Round.class);
        verify(roundRepository, org.mockito.Mockito.atLeastOnce()).save(captor.capture());
        return captor.getAllValues().stream()
                .filter(candidate -> candidate != finishedRound)
                .findFirst().orElseThrow();
    }

    @Test
    void roundRotationSkipsPlayersMarkedLeft() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player playerA = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player playerB = player(session, 2L, 1, PlayerStatus.LEFT);
        Player playerC = player(session, 3L, 2, PlayerStatus.ACTIVE);
        anchorCard(playerA, song(100, "Anchor A", 1990));
        anchorCard(playerB, song(101, "Anchor B", 1990));
        anchorCard(playerC, song(102, "Anchor C", 1990));
        Song roundSong = song(200, "Round Song", 2000);
        Round round = round(session, 10L, 1, playerA, playerC, roundSong);
        round.setPlacementCorrect(false);

        gameSessionService.scoreRoundEffect(round.getId());
        advanceAfterRevealHold(round);

        org.mockito.ArgumentCaptor<Round> captor = org.mockito.ArgumentCaptor.forClass(Round.class);
        verify(roundRepository, org.mockito.Mockito.atLeastOnce()).save(captor.capture());
        Round nextRound = captor.getAllValues().stream()
                .filter(candidate -> candidate.getRoundNumber() == 2)
                .findFirst().orElseThrow();

        assertThat(nextRound.getActivePlayer().getId()).isEqualTo(playerC.getId());
        assertThat(nextRound.getDjPlayer().getId()).isEqualTo(playerA.getId());
    }

    @Test
    void turnTimeoutSkipsTheTurnWithoutMarkingTheActivePlayerLeft() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player bystander = player(session, 3L, 2, PlayerStatus.ACTIVE);
        anchorCard(active, song(100, "Anchor A", 1990));
        anchorCard(dj, song(101, "Anchor B", 1990));
        anchorCard(bystander, song(103, "Anchor C", 1990));
        active.setDisconnectedAt(Instant.now().minusSeconds(90));
        Song roundSong = song(200, "Round Song", 2000);
        Round round = round(session, 10L, 1, active, dj, roundSong);
        lenient().when(playerRepository.findById(active.getId())).thenReturn(Optional.of(active));

        gameSessionService.turnTimeoutEffect(active.getId());

        assertThat(active.getStatus()).isEqualTo(PlayerStatus.ACTIVE);
        assertThat(round.getStatus()).isEqualTo(RoundStatus.SCORED);
        assertThat(round.getPlacementCorrect()).isFalse();
        assertThat(round.getPlacedPosition()).isNull();
    }

    @Test
    void turnTimeoutIsANoOpWhenThePlayerHasAlreadyReconnected() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        active.setDisconnectedAt(null);
        Song roundSong = song(200, "Round Song", 2000);
        Round round = round(session, 10L, 1, active, dj, roundSong);
        lenient().when(playerRepository.findById(active.getId())).thenReturn(Optional.of(active));

        gameSessionService.turnTimeoutEffect(active.getId());

        assertThat(active.getStatus()).isEqualTo(PlayerStatus.ACTIVE);
        assertThat(round.getStatus()).isEqualTo(RoundStatus.AWAITING_PLACEMENT);
    }

    @Test
    void theFirstDisconnectsTurnTimeoutIsANoOpAfterAReconnectAndASecondDisconnect() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        player(session, 3L, 2, PlayerStatus.ACTIVE);
        anchorCard(active, song(100, "Anchor A", 1990));
        Instant firstDisconnectedAt = Instant.now().minusSeconds(90);
        Instant secondDisconnectedAt = Instant.now().minusSeconds(30);
        active.setConnected(false);
        active.setDisconnectedAt(secondDisconnectedAt);
        Round round = round(session, 10L, 1, active, dj, song(200, "Round Song", 2000));
        lenient().when(playerRepository.findById(active.getId())).thenReturn(Optional.of(active));

        gameSessionService.turnTimeoutEffect(active.getId(), firstDisconnectedAt);

        assertThat(active.getStatus()).isEqualTo(PlayerStatus.ACTIVE);
        assertThat(round.getStatus()).isEqualTo(RoundStatus.AWAITING_PLACEMENT);

        gameSessionService.turnTimeoutEffect(active.getId(), secondDisconnectedAt);

        assertThat(active.getStatus()).isEqualTo(PlayerStatus.ACTIVE);
        assertThat(round.getStatus()).isEqualTo(RoundStatus.SCORED);
    }

    @Test
    void leavingAfterLockingAPlacementKeepsItAndTheRoundStillScores() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        player(session, 3L, 2, PlayerStatus.ACTIVE);
        anchorCard(active, song(100, "Anchor A", 1990));
        Round round = round(session, 10L, 1, active, dj, song(200, "Round Song", 2000));
        gameSessionService.lockInPlacement(session.getId(), active.getUser().getId(), new PlaceCardRequest(1));

        gameSessionService.leavePlayer(session.getId(), active.getUser().getId());

        assertThat(active.getStatus()).isEqualTo(PlayerStatus.LEFT);
        assertThat(round.getStatus()).isEqualTo(RoundStatus.COUNTDOWN);
        assertThat(round.getPlacedPosition()).isEqualTo(1);
        assertThat(round.getPlacementCorrect()).isTrue();

        gameSessionService.startBettingWindowEffect(round.getId());

        assertThat(round.getStatus()).isEqualTo(RoundStatus.SCORED);
        assertThat(active.getTimeline()).hasSize(2);
    }

    @Test
    void aDisconnectIsSkippedWhileThePlayerStillHasAnOpenSocket() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        round(session, 10L, 1, active, dj, song(200, "Round Song", 2000));

        gameSessionService.disconnectPlayer(session.getId(), active.getUser().getId(), () -> true);

        assertThat(active.isConnected()).isTrue();
        assertThat(active.getDisconnectedAt()).isNull();
        assertThat(session.getZeroConnectedSince()).isNull();
    }

    @Test
    void aReconnectIsSkippedOnceEverySocketOfThePlayerClosedAgain() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        round(session, 10L, 1, active, dj, song(200, "Round Song", 2000));
        Instant disconnectedAt = Instant.now().minusSeconds(5);
        active.setConnected(false);
        active.setDisconnectedAt(disconnectedAt);

        gameSessionService.reconnectPlayer(session.getId(), active.getUser().getId(), () -> false);

        assertThat(active.isConnected()).isFalse();
        assertThat(active.getDisconnectedAt()).isEqualTo(disconnectedAt);
    }

    @Test
    void aRoundEventCarriesTheWholeSessionAndKeepsTheAnswerHiddenBeforeTheReveal() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        anchorCard(active, song(100, "Anchor A", 1990));
        round(session, 10L, 1, active, dj, song(200, "Round Song", 2000));

        gameSessionService.lockInPlacement(session.getId(), active.getUser().getId(), new PlaceCardRequest(1));

        org.mockito.ArgumentCaptor<Object> events = org.mockito.ArgumentCaptor.forClass(Object.class);
        verify(eventPublisher, org.mockito.Mockito.atLeastOnce()).publishEvent(events.capture());
        SessionBroadcastEvent lockedEvent = events.getAllValues().stream()
                .filter(SessionBroadcastEvent.class::isInstance)
                .map(SessionBroadcastEvent.class::cast)
                .filter(event -> event.type() == SessionEventType.GUESS_LOCKED)
                .findFirst()
                .orElseThrow();
        assertThat(lockedEvent.session().id()).isEqualTo(session.getId());
        assertThat(lockedEvent.session().players()).extracting(PlayerDTO::id).containsExactlyInAnyOrder(active.getId(), dj.getId());
        assertThat(lockedEvent.session().currentRound()).isSameAs(lockedEvent.payload());
        assertThat(lockedEvent.session().currentRound().placementCorrect()).isNull();
        assertThat(lockedEvent.session().currentRound().revealedTitle()).isNull();
    }

    @Test
    void aSecondLockInIsRejectedWithoutASecondBroadcastOrCountdown() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        anchorCard(active, song(100, "Anchor A", 1990));
        round(session, 10L, 1, active, dj, song(200, "Round Song", 2000));

        gameSessionService.lockInPlacement(session.getId(), active.getUser().getId(), new PlaceCardRequest(1));

        assertThatThrownBy(() -> gameSessionService.lockInPlacement(
                session.getId(), active.getUser().getId(), new PlaceCardRequest(1)))
                .isInstanceOf(ConflictException.class);
        org.mockito.ArgumentCaptor<Object> events = org.mockito.ArgumentCaptor.forClass(Object.class);
        verify(eventPublisher, org.mockito.Mockito.atLeastOnce()).publishEvent(events.capture());
        assertThat(events.getAllValues())
                .filteredOn(SessionBroadcastEvent.class::isInstance)
                .map(event -> ((SessionBroadcastEvent) event).type())
                .containsOnlyOnce(SessionEventType.GUESS_LOCKED);
    }

    @Test
    void aBetArrivingAfterScoringIsRejectedWithoutSpendingAToken() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player bettor = player(session, 3L, 2, PlayerStatus.ACTIVE);
        anchorCard(active, song(100, "Anchor A", 1990));
        bettor.setTokenCount(1);
        Round round = round(session, 10L, 1, active, dj, song(200, "Round Song", 2000));
        round.setPlacedPosition(1);
        round.setPlacementCorrect(true);
        round.setStatus(RoundStatus.SCORED);

        assertThatThrownBy(() -> gameSessionService.placeBet(session.getId(), bettor.getUser().getId(), 0))
                .isInstanceOf(ConflictException.class);
        verify(betRepository, never()).insertBet(anyLong(), anyLong(), anyInt(), any());
        verify(playerRepository, never()).deductToken(anyLong());
    }

    @Test
    void aSecondRevealOfAnAlreadyScoredRoundChangesNothing() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        anchorCard(active, song(100, "Anchor A", 1990));
        Round round = round(session, 10L, 1, active, dj, song(200, "Round Song", 2000));
        round.setPlacedPosition(1);
        round.setPlacementCorrect(true);
        round.setStatus(RoundStatus.REVEALED);

        gameSessionService.revealEffect(round.getId());
        gameSessionService.revealEffect(round.getId());

        assertThat(active.getTimeline()).hasSize(2);
        verify(eventPublisher, org.mockito.Mockito.times(1)).publishEvent(any(org.dariusturcu.backend.research.ScoredTurn.class));
    }

    @Test
    void aCountdownTimerFromBeforeARestartDoesNothing() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Round round = round(session, 10L, 1, active, dj, song(200, "Round Song", 2000));
        Instant restartedLockedInAt = Instant.now();
        round.setStatus(RoundStatus.COUNTDOWN);
        round.setPlacementCorrect(false);
        round.setLockedInAt(restartedLockedInAt);

        gameSessionService.startBettingWindowEffect(round.getId(), restartedLockedInAt.minusSeconds(2));

        assertThat(round.getStatus()).isEqualTo(RoundStatus.COUNTDOWN);

        gameSessionService.startBettingWindowEffect(round.getId(), restartedLockedInAt);

        assertThat(round.getStatus()).isEqualTo(RoundStatus.SCORED);
    }

    @Test
    void aBettingWindowTimerFromBeforeARestartDoesNothing() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Round round = round(session, 10L, 1, active, dj, song(200, "Round Song", 2000));
        Instant restartedWindowEndsAt = Instant.now().plus(RoundTiming.BETTING_WINDOW);
        round.setStatus(RoundStatus.BETTING);
        round.setPlacementCorrect(false);
        round.setBettingWindowEndsAt(restartedWindowEndsAt);

        gameSessionService.revealEffect(round.getId(), restartedWindowEndsAt.minusSeconds(5));

        assertThat(round.getStatus()).isEqualTo(RoundStatus.BETTING);
        assertThat(round.getRevealedAt()).isNull();

        gameSessionService.revealEffect(round.getId(), restartedWindowEndsAt);

        assertThat(round.getStatus()).isEqualTo(RoundStatus.SCORED);
    }

    @Test
    void aRevealHoldTimerFromBeforeARestartDoesNothing() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player playerA = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player playerB = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Round round = round(session, 10L, 1, playerA, playerB, song(200, "Round Song", 2000));
        Instant restartedScoredAt = Instant.now();
        round.setStatus(RoundStatus.SCORED);
        round.setScoredAt(restartedScoredAt);

        gameSessionService.advanceRoundEffect(round.getId(), restartedScoredAt.minusSeconds(3));

        verify(roundRepository, never()).save(any(Round.class));

        gameSessionService.advanceRoundEffect(round.getId(), restartedScoredAt);

        assertThat(savedRoundNumbers()).contains(2);
    }

    @Test
    void bettingWindowIsSkippedEntirelyWhenNoPlayerHoldsAToken() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player bystander = player(session, 3L, 2, PlayerStatus.ACTIVE);
        bystander.setTokenCount(0);
        anchorCard(active, song(100, "Anchor A", 1990));
        anchorCard(dj, song(101, "Anchor B", 1990));
        anchorCard(bystander, song(102, "Anchor C", 1990));
        Song roundSong = song(200, "Round Song", 2000);
        Round round = round(session, 10L, 1, active, dj, roundSong);
        round.setStatus(RoundStatus.COUNTDOWN);
        round.setPlacementCorrect(false);

        gameSessionService.startBettingWindowEffect(round.getId());

        assertThat(round.getStatus()).isEqualTo(RoundStatus.SCORED);
        assertThat(round.getRevealedAt()).isNotNull();
    }

    @Test
    void bettingWindowOpensWhenAnEligibleBettorHoldsAToken() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player bystander = player(session, 3L, 2, PlayerStatus.ACTIVE);
        bystander.setTokenCount(1);
        Song roundSong = song(200, "Round Song", 2000);
        Round round = round(session, 10L, 1, active, dj, roundSong);
        round.setStatus(RoundStatus.COUNTDOWN);

        gameSessionService.startBettingWindowEffect(round.getId());

        assertThat(round.getStatus()).isEqualTo(RoundStatus.BETTING);
        assertThat(round.getBettingWindowEndsAt()).isNotNull();
    }

    @Test
    void openingTheBettingWindowPublishesABettingOpenedEvent() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player bystander = player(session, 3L, 2, PlayerStatus.ACTIVE);
        bystander.setTokenCount(1);
        Round round = round(session, 10L, 1, active, dj, song(200, "Round Song", 2000));
        round.setStatus(RoundStatus.COUNTDOWN);

        gameSessionService.startBettingWindowEffect(round.getId());

        org.mockito.ArgumentCaptor<Object> events = org.mockito.ArgumentCaptor.forClass(Object.class);
        verify(eventPublisher, org.mockito.Mockito.atLeastOnce()).publishEvent(events.capture());
        assertThat(events.getAllValues())
                .filteredOn(SessionBroadcastEvent.class::isInstance)
                .map(event -> ((SessionBroadcastEvent) event).type())
                .contains(SessionEventType.BETTING_OPENED);
    }

    @Test
    void theActivePlayersPlacementPreviewIsRelayedToTheSession() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        anchorCard(active, song(100, "Anchor A", 1990));
        round(session, 10L, 1, active, dj, song(200, "Round Song", 2000));

        gameSessionService.previewPlacement(session.getId(), active.getUser().getId(),
                new PlacementPreviewRequest(1, 0.5, -0.3, PlacementPreviewPhase.DRAGGING));

        org.mockito.ArgumentCaptor<Object> events = org.mockito.ArgumentCaptor.forClass(Object.class);
        verify(eventPublisher).publishEvent(events.capture());
        SessionBroadcastEvent event = (SessionBroadcastEvent) events.getValue();
        assertThat(event.type()).isEqualTo(SessionEventType.PLACEMENT_PREVIEW);
        assertThat(event.payload()).isEqualTo(new PlacementPreviewDTO(
                10L, active.getId(), 1, 0.5, -0.3, PlacementPreviewPhase.DRAGGING));
    }

    @Test
    void placementPreviewCoordinatesAreClampedToTheTimelineRanges() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        round(session, 10L, 1, active, dj, song(200, "Round Song", 2000));

        gameSessionService.previewPlacement(session.getId(), active.getUser().getId(),
                new PlacementPreviewRequest(0, -1.0, -5.0, PlacementPreviewPhase.DRAGGING));
        gameSessionService.previewPlacement(session.getId(), active.getUser().getId(),
                new PlacementPreviewRequest(null, 2.0, 5.0, PlacementPreviewPhase.DRAGGING));

        org.mockito.ArgumentCaptor<Object> events = org.mockito.ArgumentCaptor.forClass(Object.class);
        verify(eventPublisher, org.mockito.Mockito.times(2)).publishEvent(events.capture());
        assertThat(events.getAllValues())
                .filteredOn(SessionBroadcastEvent.class::isInstance)
                .map(event -> ((SessionBroadcastEvent) event).payload())
                .containsExactly(
                        new PlacementPreviewDTO(10L, active.getId(), 0, 0.0, -2.0, PlacementPreviewPhase.DRAGGING),
                        new PlacementPreviewDTO(10L, active.getId(), null, 1.0, 2.0, PlacementPreviewPhase.DRAGGING));
    }

    @Test
    void placementPreviewsBeyondTheRateLimitAreDroppedSilently() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        round(session, 10L, 1, active, dj, song(200, "Round Song", 2000));

        for (int previewIndex = 0; previewIndex < 31; previewIndex++) {
            gameSessionService.previewPlacement(session.getId(), active.getUser().getId(),
                    new PlacementPreviewRequest(0, 0.5, 0.5, PlacementPreviewPhase.DRAGGING));
        }

        verify(eventPublisher, org.mockito.Mockito.times(30)).publishEvent(any(SessionBroadcastEvent.class));
    }

    @Test
    void onlyTheActivePlayerCanPreviewAPlacement() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        round(session, 10L, 1, active, dj, song(200, "Round Song", 2000));

        assertThatThrownBy(() -> gameSessionService.previewPlacement(session.getId(), dj.getUser().getId(),
                new PlacementPreviewRequest(0, null, null, null)))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void aPlacementPreviewAfterLockInIsIgnored() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Round round = round(session, 10L, 1, active, dj, song(200, "Round Song", 2000));
        round.setStatus(RoundStatus.COUNTDOWN);

        gameSessionService.previewPlacement(session.getId(), active.getUser().getId(),
                new PlacementPreviewRequest(0, null, null, null));

        verify(eventPublisher, org.mockito.Mockito.never()).publishEvent(any(Object.class));
    }

    @Test
    void anOutOfRangeGapInPlacementPreviewIsRejected() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        anchorCard(active, song(100, "Anchor A", 1990));
        round(session, 10L, 1, active, dj, song(200, "Round Song", 2000));

        assertThatThrownBy(() -> gameSessionService.previewPlacement(session.getId(), active.getUser().getId(),
                new PlacementPreviewRequest(2, 0.5, 0.5, PlacementPreviewPhase.DRAGGING)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> gameSessionService.previewPlacement(session.getId(), active.getUser().getId(),
                new PlacementPreviewRequest(-1, 0.5, 0.5, PlacementPreviewPhase.DRAGGING)))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void aRoundStartPopulatesThePreviewGateSoABurstOfFramesNeverQueriesTheDatabase() {
        Group group = groupWithTwoConnectedMembers();
        when(groupRepository.findById(GROUP_ID)).thenReturn(Optional.of(group));
        group.getStagedSongIds().addAll(catalogPool(STARTABLE_POOL_SIZE));
        lenient().when(gameSessionRepository.save(any(GameSession.class))).thenAnswer(invocation -> {
            GameSession saved = invocation.getArgument(0);
            if (saved.getId() == null) {
                saved.setId(1L);
            }
            long nextPlayerId = 1L;
            for (Player player : saved.getPlayers()) {
                if (player.getId() == null) {
                    player.setId(nextPlayerId++);
                }
            }
            queueOwner = saved;
            return saved;
        });
        lenient().when(roundRepository.save(any(Round.class))).thenAnswer(invocation -> {
            Round saved = invocation.getArgument(0);
            if (saved.getId() == null) {
                saved.setId(10L);
            }
            return saved;
        });

        GameSession startedSession = gameSessionService.startSession(GROUP_ID);
        Player activePlayer = startedSession.getPlayers().getFirst();
        org.mockito.Mockito.clearInvocations(gameSessionRepository, roundRepository, eventPublisher);
        ReflectionTestUtils.setField(placementPreviewService, "placementPreviewRateLimiter",
                new org.dariusturcu.backend.ratelimit.RateLimiterRegistry(100, java.time.Duration.ofSeconds(1)));

        for (int frameIndex = 0; frameIndex < 50; frameIndex++) {
            gameSessionService.previewPlacement(startedSession.getId(), activePlayer.getUser().getId(),
                    new PlacementPreviewRequest(0, 0.4, 0.2, PlacementPreviewPhase.DRAGGING));
        }

        verify(gameSessionRepository, never()).findById(anyLong());
        verify(roundRepository, never()).findTopBySessionOrderByRoundNumberDesc(any());
        verify(eventPublisher, org.mockito.Mockito.times(50)).publishEvent(any(SessionBroadcastEvent.class));
    }

    @Test
    void aPreviewFrameAfterRoundScoredOrSessionEndedIsDroppedWithoutLoadingFromTheDatabase() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        anchorCard(active, song(100, "Anchor A", 1990));
        anchorCard(dj, song(101, "Anchor B", 1990));
        Round round = round(session, 10L, 1, active, dj, song(200, "Round Song", 2000));
        gameSessionService.previewPlacement(session.getId(), active.getUser().getId(),
                new PlacementPreviewRequest(0, 0.5, 0.5, PlacementPreviewPhase.DRAGGING));

        round.setPlacementCorrect(false);
        gameSessionService.scoreRoundEffect(round.getId());
        org.mockito.Mockito.clearInvocations(gameSessionRepository, roundRepository, eventPublisher);

        gameSessionService.previewPlacement(session.getId(), active.getUser().getId(),
                new PlacementPreviewRequest(0, 0.5, 0.5, PlacementPreviewPhase.DRAGGING));

        verify(gameSessionRepository, never()).findById(anyLong());
        verify(eventPublisher, never()).publishEvent(any(Object.class));

        advanceAfterRevealHold(round);
        gameSessionService.previewPlacement(session.getId(), dj.getUser().getId(),
                new PlacementPreviewRequest(0, 0.5, 0.5, PlacementPreviewPhase.DRAGGING));

        gameSessionService.abandonSession(session.getId());
        org.mockito.Mockito.clearInvocations(gameSessionRepository, roundRepository, eventPublisher);

        gameSessionService.previewPlacement(session.getId(), dj.getUser().getId(),
                new PlacementPreviewRequest(0, 0.5, 0.5, PlacementPreviewPhase.DRAGGING));
        gameSessionService.previewPlacement(session.getId(), dj.getUser().getId(),
                new PlacementPreviewRequest(0, 0.5, 0.5, PlacementPreviewPhase.DRAGGING));

        verify(gameSessionRepository, org.mockito.Mockito.times(1)).findById(session.getId());
        verify(eventPublisher, never()).publishEvent(any(Object.class));
    }

    @Test
    void aCacheMissLoadsTheSessionOnceAndServesSubsequentFramesFromMemory() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        anchorCard(active, song(100, "Anchor A", 1990));
        round(session, 10L, 1, active, dj, song(200, "Round Song", 2000));

        for (int frameIndex = 0; frameIndex < 25; frameIndex++) {
            gameSessionService.previewPlacement(session.getId(), active.getUser().getId(),
                    new PlacementPreviewRequest(0, 0.5, 0.5, PlacementPreviewPhase.DRAGGING));
        }

        verify(gameSessionRepository, org.mockito.Mockito.times(1)).findById(session.getId());
        verify(roundRepository, org.mockito.Mockito.times(1)).findTopBySessionOrderByRoundNumberDesc(session);
        verify(eventPublisher, org.mockito.Mockito.times(25)).publishEvent(any(SessionBroadcastEvent.class));
    }

    @Test
    void startingTheNextRoundReplacesTheGateEntrySoThePreviousActivePlayerIsRejected() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player playerA = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player playerB = player(session, 2L, 1, PlayerStatus.ACTIVE);
        anchorCard(playerA, song(100, "Anchor A", 1990));
        anchorCard(playerB, song(101, "Anchor B", 1990));
        Round firstRound = round(session, 10L, 1, playerA, playerB, song(200, "Round Song", 2000));
        gameSessionService.previewPlacement(session.getId(), playerA.getUser().getId(),
                new PlacementPreviewRequest(0, 0.5, 0.5, PlacementPreviewPhase.DRAGGING));

        lenient().when(roundRepository.save(any(Round.class))).thenAnswer(invocation -> {
            Round saved = invocation.getArgument(0);
            if (saved.getId() == null) {
                saved.setId(11L);
            }
            return saved;
        });
        firstRound.setPlacementCorrect(false);
        gameSessionService.scoreRoundEffect(firstRound.getId());
        advanceAfterRevealHold(firstRound);
        org.mockito.Mockito.clearInvocations(gameSessionRepository, roundRepository, eventPublisher);

        assertThatThrownBy(() -> gameSessionService.previewPlacement(session.getId(), playerA.getUser().getId(),
                new PlacementPreviewRequest(0, 0.5, 0.5, PlacementPreviewPhase.DRAGGING)))
                .isInstanceOf(AccessDeniedException.class);

        gameSessionService.previewPlacement(session.getId(), playerB.getUser().getId(),
                new PlacementPreviewRequest(0, 0.5, 0.5, PlacementPreviewPhase.DRAGGING));

        verify(gameSessionRepository, never()).findById(anyLong());
        verify(eventPublisher).publishEvent(any(SessionBroadcastEvent.class));
    }

    @Test
    void scoringHoldsTheRevealBeforeStartingTheNextRound() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player playerA = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player playerB = player(session, 2L, 1, PlayerStatus.ACTIVE);
        anchorCard(playerA, song(100, "Anchor A", 1990));
        anchorCard(playerB, song(101, "Anchor B", 1990));
        Round round = round(session, 10L, 1, playerA, playerB, song(200, "Round Song", 2000));
        round.setPlacementCorrect(false);

        gameSessionService.scoreRoundEffect(round.getId());

        assertThat(round.getStatus()).isEqualTo(RoundStatus.SCORED);
        assertThat(round.getScoredAt()).isNotNull();
        assertThat(savedRoundNumbers()).doesNotContain(2);

        advanceAfterRevealHold(round);

        assertThat(savedRoundNumbers()).contains(2);
    }

    @Test
    void advancingAfterTheRevealHoldIsANoOpOnceTheSessionHasEnded() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player playerA = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player playerB = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Round round = round(session, 10L, 1, playerA, playerB, song(200, "Round Song", 2000));
        round.setStatus(RoundStatus.SCORED);
        session.setStatus(SessionStatus.COMPLETED);

        gameSessionService.advanceRoundEffect(round.getId());

        assertThat(savedRoundNumbers()).doesNotContain(2);
    }

    @Test
    void advancingAfterTheRevealHoldIsANoOpWhenANewerRoundAlreadyExists() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player playerA = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player playerB = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Round scoredRound = round(session, 10L, 1, playerA, playerB, song(200, "Round Song", 2000));
        scoredRound.setStatus(RoundStatus.SCORED);
        round(session, 11L, 2, playerB, playerA, song(201, "Next Song", 2001));

        gameSessionService.advanceRoundEffect(scoredRound.getId());

        assertThat(savedRoundNumbers()).doesNotContain(3);
    }

    @Test
    void advancingDrawsTheNextQueuedSongAndKeepsEveryQueueRow() {
        GameSession session = session(DjMode.ROTATING, 10);
        session.setNextQueuePosition(1);
        Player playerA = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player playerB = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Round round = round(session, 10L, 1, playerA, playerB, song(200, "Round Song", 2000));
        round.setStatus(RoundStatus.SCORED);

        gameSessionService.advanceRoundEffect(round.getId());

        ArgumentCaptor<Round> nextRound = ArgumentCaptor.forClass(Round.class);
        verify(roundRepository).save(nextRound.capture());
        assertThat(nextRound.getValue().getSong().getId()).isEqualTo(901L);
        assertThat(session.getNextQueuePosition()).isEqualTo(2);
        assertThat(session.getSongQueue()).containsExactly(900L, 901L, 902L);
    }

    @Test
    void aSessionWithoutAQueuePositionKeepsConsumingItsQueueFromTheFront() {
        GameSession session = session(DjMode.ROTATING, 10);
        session.setNextQueuePosition(null);
        Player playerA = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player playerB = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Round round = round(session, 10L, 1, playerA, playerB, song(200, "Round Song", 2000));
        round.setStatus(RoundStatus.SCORED);

        gameSessionService.advanceRoundEffect(round.getId());

        ArgumentCaptor<Round> nextRound = ArgumentCaptor.forClass(Round.class);
        verify(roundRepository).save(nextRound.capture());
        assertThat(nextRound.getValue().getSong().getId()).isEqualTo(900L);
        assertThat(session.getNextQueuePosition()).isNull();
        assertThat(session.getSongQueue()).containsExactly(901L, 902L);
    }

    @Test
    void advancingPastTheLastQueuePositionCompletesTheSession() {
        GameSession session = session(DjMode.ROTATING, 10);
        session.setNextQueuePosition(session.getSongQueue().size());
        Player playerA = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player playerB = player(session, 2L, 1, PlayerStatus.ACTIVE);
        anchorCard(playerA, song(100, "Anchor A", 1990));
        anchorCard(playerB, song(101, "Anchor B", 1990));
        Round round = round(session, 10L, 1, playerA, playerB, song(200, "Round Song", 2000));
        round.setStatus(RoundStatus.SCORED);

        gameSessionService.advanceRoundEffect(round.getId());

        assertThat(session.getStatus()).isEqualTo(SessionStatus.COMPLETED);
    }

    @Test
    void advancingWithNoSongLeftCompletesTheSessionOnTheCurrentStandings() {
        GameSession session = session(DjMode.ROTATING, 10);
        session.getSongQueue().clear();
        Player playerA = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player playerB = player(session, 2L, 1, PlayerStatus.ACTIVE);
        anchorCard(playerA, song(100, "Anchor A", 1990));
        anchorCard(playerA, song(101, "Anchor A Two", 1995));
        anchorCard(playerB, song(102, "Anchor B", 1990));
        Round round = round(session, 10L, 1, playerA, playerB, song(200, "Round Song", 2000));
        round.setStatus(RoundStatus.SCORED);

        gameSessionService.advanceRoundEffect(round.getId());

        assertThat(session.getStatus()).isEqualTo(SessionStatus.COMPLETED);
        assertThat(savedRoundNumbers()).doesNotContain(2);
        SessionResultsStore.PlayedResults playedResults = resultsStore.get(session.getGroupId()).orElseThrow();
        assertThat(playedResults.results().cardCountRanking().getFirst().playerId()).isEqualTo(playerA.getId());
        assertThat(playedResults.playerUserIds()).containsExactlyInAnyOrder(playerA.getUser().getId(), playerB.getUser().getId());
        verify(groupSessionStateService).recordGameSessionEnded(session.getGroupId());
    }

    private Round scoredTurnAfter(GameSession session, List<Player> activePlayersSoFar, Player dj) {
        session.setCurrentGameRoundNumber(1);
        List<Round> turns = new ArrayList<>();
        long roundId = 10L;
        for (Player activePlayer : activePlayersSoFar) {
            Round turn = round(session, roundId, (int) (roundId - 9L), activePlayer, dj, song(200 + roundId, "Turn Song " + roundId, 2000));
            turn.setGameRoundNumber(1);
            turn.setStatus(RoundStatus.SCORED);
            turns.add(turn);
            roundId++;
        }
        lenient().when(roundRepository.findBySessionOrderByRoundNumberAsc(session)).thenReturn(turns);
        return turns.getLast();
    }

    private List<Round> savedRounds() {
        org.mockito.ArgumentCaptor<Round> captor = org.mockito.ArgumentCaptor.forClass(Round.class);
        verify(roundRepository, org.mockito.Mockito.atLeastOnce()).save(captor.capture());
        return captor.getAllValues();
    }

    @Test
    void theRoundCounterStaysPutUntilEveryPlayerHasHadATurn() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player playerA = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player playerB = player(session, 2L, 1, PlayerStatus.ACTIVE);
        player(session, 3L, 2, PlayerStatus.ACTIVE);
        Round finishedTurn = scoredTurnAfter(session, List.of(playerA), playerB);

        gameSessionService.advanceRoundEffect(finishedTurn.getId());

        Round nextTurn = savedRounds().getLast();
        assertThat(nextTurn.getActivePlayer()).isEqualTo(playerB);
        assertThat(nextTurn.getGameRoundNumber()).isEqualTo(1);
        assertThat(session.getCurrentGameRoundNumber()).isEqualTo(1);
    }

    @Test
    void theRoundCounterAdvancesOnceTheRotationComesBackAround() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player playerA = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player playerB = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player playerC = player(session, 3L, 2, PlayerStatus.ACTIVE);
        Round finishedTurn = scoredTurnAfter(session, List.of(playerA, playerB, playerC), playerA);

        gameSessionService.advanceRoundEffect(finishedTurn.getId());

        Round nextTurn = savedRounds().getLast();
        assertThat(nextTurn.getActivePlayer()).isEqualTo(playerA);
        assertThat(nextTurn.getGameRoundNumber()).isEqualTo(2);
    }

    @Test
    void aFixedDjSittingMidOrderDoesNotSplitTheRound() {
        GameSession session = session(DjMode.FIXED, 10);
        Player playerA = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player fixedDj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player playerC = player(session, 3L, 2, PlayerStatus.ACTIVE);
        session.setFixedDjPlayerId(fixedDj.getId());
        when(playerRepository.findById(fixedDj.getId())).thenReturn(Optional.of(fixedDj));
        Round finishedTurn = scoredTurnAfter(session, List.of(playerC), fixedDj);

        gameSessionService.advanceRoundEffect(finishedTurn.getId());

        Round nextTurn = savedRounds().getLast();
        assertThat(nextTurn.getActivePlayer()).isEqualTo(playerA);
        assertThat(nextTurn.getGameRoundNumber()).isEqualTo(1);
    }

    @Test
    void reachingTheWinConditionMidRoundLetsTheRestOfTheRoundPlay() {
        GameSession session = session(DjMode.ROTATING, 2);
        Player playerA = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player playerB = player(session, 2L, 1, PlayerStatus.ACTIVE);
        player(session, 3L, 2, PlayerStatus.ACTIVE);
        anchorCard(playerA, song(100, "Anchor A", 1990));
        anchorCard(playerA, song(101, "Anchor A Two", 1995));
        Round finishedTurn = scoredTurnAfter(session, List.of(playerA), playerB);

        gameSessionService.advanceRoundEffect(finishedTurn.getId());

        assertThat(session.getStatus()).isEqualTo(SessionStatus.IN_PROGRESS);
        assertThat(savedRounds().getLast().getActivePlayer()).isEqualTo(playerB);
        verify(groupSessionStateService, never()).recordGameSessionEnded(anyLong());
    }

    @Test
    void resultRowsCarryEachPlayersAvatarAndTurnOrder() {
        String avatarUrl = "https://example.com/avatar.png";
        GameSession session = session(DjMode.ROTATING, 2);
        Player playerA = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player playerB = player(session, 2L, 1, PlayerStatus.ACTIVE);
        playerB.setAvatarUrl(avatarUrl);
        anchorCard(playerA, song(100, "Anchor A", 1990));
        anchorCard(playerB, song(101, "Anchor B", 1990));
        anchorCard(playerB, song(102, "Anchor B Two", 1995));
        Round finishedTurn = scoredTurnAfter(session, List.of(playerA, playerB), playerA);

        gameSessionService.advanceRoundEffect(finishedTurn.getId());

        SessionResultsDTO results = resultsStore.get(session.getGroupId()).orElseThrow().results();
        assertThat(results.cardCountRanking())
                .extracting(PlayerResultDTO::playerId, PlayerResultDTO::turnOrder, PlayerResultDTO::avatarUrl)
                .containsExactly(tuple(2L, 1, avatarUrl), tuple(1L, 0, null));
        assertThat(results.mostArtistsGuessed())
                .extracting(LeaderboardEntryDTO::playerId, LeaderboardEntryDTO::turnOrder, LeaderboardEntryDTO::avatarUrl)
                .containsExactlyInAnyOrder(tuple(1L, 0, null), tuple(2L, 1, avatarUrl));
    }

    @Test
    void theGameEndsAtTheEndOfTheRoundAndTiedPlayersShareFirstPlace() {
        GameSession session = session(DjMode.ROTATING, 2);
        Player playerA = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player playerB = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player playerC = player(session, 3L, 2, PlayerStatus.ACTIVE);
        anchorCard(playerA, song(100, "Anchor A", 1990));
        anchorCard(playerA, song(101, "Anchor A Two", 1995));
        anchorCard(playerB, song(102, "Anchor B", 1990));
        anchorCard(playerB, song(103, "Anchor B Two", 1995));
        anchorCard(playerC, song(104, "Anchor C", 1990));
        playerA.setTotalTitlesGuessed(3);
        playerB.setTotalTitlesGuessed(3);
        playerC.setTotalTitlesGuessed(1);
        Round finishedTurn = scoredTurnAfter(session, List.of(playerA, playerB, playerC), playerA);

        gameSessionService.advanceRoundEffect(finishedTurn.getId());

        assertThat(session.getStatus()).isEqualTo(SessionStatus.COMPLETED);
        verify(groupSessionStateService).recordGameSessionEnded(session.getGroupId());
        SessionResultsDTO results = resultsStore.get(session.getGroupId()).orElseThrow().results();
        assertThat(results.cardCountRanking()).extracting(PlayerResultDTO::rank).containsExactly(1, 1, 3);
        assertThat(results.mostTitlesGuessed()).extracting(LeaderboardEntryDTO::rank).containsExactly(1, 1, 3);
        assertThat(results.mostArtistsGuessed()).extracting(LeaderboardEntryDTO::rank).containsExactly(1, 1, 1);
    }

    @Test
    void startingARoundStoresItsPlacementDeadline() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player playerA = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player playerB = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Round round = round(session, 10L, 1, playerA, playerB, song(200, "Round Song", 2000));
        round.setStatus(RoundStatus.SCORED);
        Instant beforeAdvance = Instant.now();

        gameSessionService.advanceRoundEffect(round.getId());

        org.mockito.ArgumentCaptor<Round> captor = org.mockito.ArgumentCaptor.forClass(Round.class);
        verify(roundRepository, org.mockito.Mockito.atLeastOnce()).save(captor.capture());
        Round nextRound = captor.getAllValues().getLast();
        assertThat(nextRound.getPlacementEndsAt()).isAfterOrEqualTo(beforeAdvance.plus(RoundTiming.PLACEMENT_WINDOW));
    }

    @Test
    void anIdleActivePlayersCardIsDiscardedWithoutMarkingThemLeft() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        anchorCard(active, song(100, "Anchor", 1990));
        Round round = round(session, 10L, 1, active, dj, song(200, "Round Song", 2000));
        round.setPlacementEndsAt(Instant.now().minus(RoundTiming.LOCK_IN_COUNTDOWN));

        gameSessionService.placementTimeoutEffect(round.getId());

        assertThat(round.getStatus()).isEqualTo(RoundStatus.SCORED);
        assertThat(round.getPlacementCorrect()).isFalse();
        assertThat(active.getTimeline()).hasSize(1);
        assertThat(active.getStatus()).isEqualTo(PlayerStatus.ACTIVE);
    }

    @Test
    void thePlacementTimeoutIsANoOpBeforeItsDeadline() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Round round = round(session, 10L, 1, active, dj, song(200, "Round Song", 2000));
        round.setPlacementEndsAt(Instant.now().plus(RoundTiming.PLACEMENT_WINDOW));

        gameSessionService.placementTimeoutEffect(round.getId());

        assertThat(round.getStatus()).isEqualTo(RoundStatus.AWAITING_PLACEMENT);
    }

    @Test
    void thePlacementTimeoutIsANoOpOnceTheCardIsLockedIn() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Round round = round(session, 10L, 1, active, dj, song(200, "Round Song", 2000));
        round.setStatus(RoundStatus.COUNTDOWN);
        round.setPlacedPosition(0);

        gameSessionService.placementTimeoutEffect(round.getId());

        assertThat(round.getStatus()).isEqualTo(RoundStatus.COUNTDOWN);
        assertThat(round.getPlacedPosition()).isZero();
    }

    @Test
    void recoveryMarksEveryPlayerDisconnectedAndStartsTheAutoAbandonClock() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player playerA = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player playerB = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Round round = round(session, 10L, 1, playerA, playerB, song(200, "Round Song", 2000));
        round.setPlacementEndsAt(Instant.now().plus(RoundTiming.PLACEMENT_WINDOW));

        gameSessionService.recoverSession(session.getId());

        assertThat(session.getPlayers()).noneMatch(Player::isConnected);
        assertThat(session.getZeroConnectedSince()).isNotNull();
    }

    @Test
    void recoveryRestartsTheDisconnectMarkOfEveryPlayerWhoHasNotLeft() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player alreadyDisconnected = player(session, 1L, 0, PlayerStatus.ACTIVE);
        alreadyDisconnected.setConnected(false);
        Instant earlierDisconnect = Instant.now().minus(Duration.ofHours(1));
        alreadyDisconnected.setDisconnectedAt(earlierDisconnect);
        Player connected = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player left = player(session, 3L, 2, PlayerStatus.LEFT);
        round(session, 10L, 1, alreadyDisconnected, connected, song(200, "Round Song", 2000));

        gameSessionService.recoverSession(session.getId());

        assertThat(alreadyDisconnected.getDisconnectedAt()).isAfter(earlierDisconnect);
        assertThat(connected.getDisconnectedAt()).isEqualTo(alreadyDisconnected.getDisconnectedAt());
        assertThat(left.getDisconnectedAt()).isNull();
    }

    @Test
    void recoveryStoresAPlacementDeadlineForARoundThatHasNone() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Round round = round(session, 10L, 1, active, dj, song(200, "Round Song", 2000));
        round.setPlacementEndsAt(null);

        gameSessionService.recoverSession(session.getId());

        assertThat(round.getPlacementEndsAt()).isAfter(Instant.now());
    }

    @Test
    void recoveryKeepsAnOpenBettingWindowAtItsStoredDeadline() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Round round = round(session, 10L, 1, active, dj, song(200, "Round Song", 2000));
        round.setStatus(RoundStatus.BETTING);
        Instant bettingWindowEndsAt = Instant.now().plus(RoundTiming.BETTING_WINDOW);
        round.setBettingWindowEndsAt(bettingWindowEndsAt);

        gameSessionService.recoverSession(session.getId());

        assertThat(round.getBettingWindowEndsAt()).isEqualTo(bettingWindowEndsAt);
    }

    @Test
    void recoveryKeepsTheRevealHoldOfAScoredRound() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player playerA = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player playerB = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Round round = round(session, 10L, 1, playerA, playerB, song(200, "Round Song", 2000));
        round.setStatus(RoundStatus.SCORED);
        Instant scoredAt = Instant.now();
        round.setScoredAt(scoredAt);

        gameSessionService.recoverSession(session.getId());

        assertThat(round.getScoredAt()).isEqualTo(scoredAt);
        advanceAfterRevealHold(round);
        assertThat(savedRoundNumbers()).contains(2);
    }

    @Test
    void anAbandonTimerFromBeforeAReconnectDoesNothing() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        round(session, 10L, 1, active, dj, song(200, "Round Song", 2000));
        Instant firstDropAt = Instant.now().minus(AUTO_ABANDON_DELAY).minusSeconds(1);
        Instant secondDropAt = Instant.now();
        session.setZeroConnectedSince(secondDropAt);

        gameSessionService.checkAutoAbandonEffect(session.getId(), firstDropAt);

        assertThat(session.getStatus()).isEqualTo(SessionStatus.IN_PROGRESS);
        verify(gameSessionRepository, never()).delete(any(GameSession.class));
    }

    @Test
    void anAbandonTimerAfterEveryPlayerReconnectedDoesNothing() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        round(session, 10L, 1, active, dj, song(200, "Round Song", 2000));
        session.setZeroConnectedSince(null);

        gameSessionService.checkAutoAbandonEffect(session.getId(), Instant.now().minus(AUTO_ABANDON_DELAY));

        verify(gameSessionRepository, never()).delete(any(GameSession.class));
    }

    @Test
    void theCurrentAbandonTimerEndsTheSessionWithoutResults() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        round(session, 10L, 1, active, dj, song(200, "Round Song", 2000));
        Instant droppedAt = Instant.now().minus(AUTO_ABANDON_DELAY);
        session.setZeroConnectedSince(droppedAt);

        gameSessionService.checkAutoAbandonEffect(session.getId(), droppedAt);

        assertThat(session.getStatus()).isEqualTo(SessionStatus.ABANDONED);
        verify(gameSessionRepository).delete(session);
    }

    @Test
    void recoveryCoversEveryInProgressSession() {
        GameSession session = session(DjMode.ROTATING, 10);
        player(session, 1L, 0, PlayerStatus.ACTIVE);
        player(session, 2L, 1, PlayerStatus.ACTIVE);
        when(gameSessionRepository.findByStatus(SessionStatus.IN_PROGRESS)).thenReturn(List.of(session));

        gameSessionService.recoverInProgressSessions();

        assertThat(session.getPlayers()).noneMatch(Player::isConnected);
    }

    @Test
    void theTitleCanOnlyBeGuessedOncePerRound() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player bystander = player(session, 3L, 2, PlayerStatus.ACTIVE);
        Song roundSong = song(200, "Bohemian Rhapsody", 1975, artist("Queen", ArtistRole.MAIN, 0));
        round(session, 10L, 1, active, dj, roundSong);

        gameSessionService.submitTitleArtistGuess(session.getId(), bystander.getUser().getId(),
                new TitleArtistGuessRequest(null, "Wrong Title"));

        assertThatThrownBy(() -> gameSessionService.submitTitleArtistGuess(session.getId(), bystander.getUser().getId(),
                new TitleArtistGuessRequest(null, "Bohemian Rhapsody")))
                .isInstanceOf(ConflictException.class);
        assertThat(bystander.getTotalTitlesGuessed()).isZero();
    }

    @Test
    void aGuessLongerThanTheLimitIsRefusedWithoutBeingRecorded() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player bystander = player(session, 3L, 2, PlayerStatus.ACTIVE);
        Song roundSong = song(200, "Bohemian Rhapsody", 1975, artist("Queen", ArtistRole.MAIN, 0));
        round(session, 10L, 1, active, dj, roundSong);
        String overlongGuess = "a".repeat(TitleArtistGuessRequest.MAX_GUESS_LENGTH + 1);

        assertThatThrownBy(() -> gameSessionService.submitTitleArtistGuess(session.getId(), bystander.getUser().getId(),
                new TitleArtistGuessRequest(null, overlongGuess)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> gameSessionService.submitTitleArtistGuess(session.getId(), bystander.getUser().getId(),
                new TitleArtistGuessRequest(overlongGuess, null)))
                .isInstanceOf(IllegalArgumentException.class);

        gameSessionService.submitTitleArtistGuess(session.getId(), bystander.getUser().getId(),
                new TitleArtistGuessRequest(null, "Bohemian Rhapsody"));
        assertThat(bystander.getTotalTitlesGuessed()).isEqualTo(1);
    }

    @Test
    void anArtistAndTheTitleGuessedSeparatelyBothCount() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player bystander = player(session, 3L, 2, PlayerStatus.ACTIVE);
        Song roundSong = song(200, "Bohemian Rhapsody", 1975, artist("Queen", ArtistRole.MAIN, 0));
        round(session, 10L, 1, active, dj, roundSong);

        gameSessionService.submitTitleArtistGuess(session.getId(), bystander.getUser().getId(),
                new TitleArtistGuessRequest("Queen", null));
        gameSessionService.submitTitleArtistGuess(session.getId(), bystander.getUser().getId(),
                new TitleArtistGuessRequest(null, "Bohemian Rhapsody"));

        assertThat(bystander.getTotalArtistsGuessed()).isEqualTo(1);
        assertThat(bystander.getTotalTitlesGuessed()).isEqualTo(1);
    }

    @Test
    void eachCorrectArtistCountsAndAWrongOneClosesArtistGuessing() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player bystander = player(session, 3L, 2, PlayerStatus.ACTIVE);
        Song roundSong = song(200, "Under Pressure", 1981,
                artist("Queen", ArtistRole.MAIN, 0), artist("David Bowie", ArtistRole.MAIN, 1), artist("Annie Lennox", ArtistRole.FEATURED, 2));
        round(session, 10L, 1, active, dj, roundSong);

        gameSessionService.submitTitleArtistGuess(session.getId(), bystander.getUser().getId(),
                new TitleArtistGuessRequest("David Bowie", null));
        gameSessionService.submitTitleArtistGuess(session.getId(), bystander.getUser().getId(),
                new TitleArtistGuessRequest("Freddie Mercury", null));

        assertThatThrownBy(() -> gameSessionService.submitTitleArtistGuess(session.getId(), bystander.getUser().getId(),
                new TitleArtistGuessRequest("Queen", null)))
                .isInstanceOf(ConflictException.class);
        assertThat(bystander.getTotalArtistsGuessed()).isEqualTo(1);
        GuessStateDTO state = gameSessionService.getGuessState(session.getId(), bystander.getUser().getId());
        assertThat(state.artistCount()).isEqualTo(3);
        assertThat(state.correctArtistCount()).isEqualTo(1);
        assertThat(state.artistGuessingClosed()).isTrue();
    }

    @Test
    void repeatingAnArtistAlreadyGuessedIsRejectedWithoutClosingArtistGuessing() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player bystander = player(session, 3L, 2, PlayerStatus.ACTIVE);
        Song roundSong = song(200, "Under Pressure", 1981,
                artist("Queen", ArtistRole.MAIN, 0), artist("David Bowie", ArtistRole.MAIN, 1));
        round(session, 10L, 1, active, dj, roundSong);

        gameSessionService.submitTitleArtistGuess(session.getId(), bystander.getUser().getId(),
                new TitleArtistGuessRequest("Queen", null));
        assertThatThrownBy(() -> gameSessionService.submitTitleArtistGuess(session.getId(), bystander.getUser().getId(),
                new TitleArtistGuessRequest("queen", null)))
                .isInstanceOf(ConflictException.class);
        gameSessionService.submitTitleArtistGuess(session.getId(), bystander.getUser().getId(),
                new TitleArtistGuessRequest("David Bowie", null));

        assertThat(bystander.getTotalArtistsGuessed()).isEqualTo(2);
        assertThat(gameSessionService.getGuessState(session.getId(), bystander.getUser().getId()).artistGuessingClosed()).isTrue();
    }

    @Test
    void theActivePlayerEarnsOneTokenForTheTitlePlusOneOfSeveralArtists() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Song roundSong = song(200, "Under Pressure", 1981,
                artist("Queen", ArtistRole.MAIN, 0), artist("David Bowie", ArtistRole.MAIN, 1));
        round(session, 10L, 1, active, dj, roundSong);

        gameSessionService.submitTitleArtistGuess(session.getId(), active.getUser().getId(),
                new TitleArtistGuessRequest(null, "Under Pressure"));
        assertThat(active.getTokenCount()).isZero();
        gameSessionService.submitTitleArtistGuess(session.getId(), active.getUser().getId(),
                new TitleArtistGuessRequest("Queen", null));
        gameSessionService.submitTitleArtistGuess(session.getId(), active.getUser().getId(),
                new TitleArtistGuessRequest("David Bowie", null));

        assertThat(active.getTokenCount()).isEqualTo(1);
        ArgumentCaptor<Object> eventCaptor = ArgumentCaptor.forClass(Object.class);
        verify(eventPublisher, org.mockito.Mockito.atLeastOnce()).publishEvent(eventCaptor.capture());
        assertThat(eventCaptor.getAllValues().stream()
                .filter(GuessResultEvent.class::isInstance)
                .map(GuessResultEvent.class::cast)
                .map(event -> event.result().tokenAwarded()))
                .containsExactly(false, true, false);
    }

    @Test
    void aBystanderNeverEarnsATokenFromGuessing() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player bystander = player(session, 3L, 2, PlayerStatus.ACTIVE);
        Song roundSong = song(200, "Bohemian Rhapsody", 1975, artist("Queen", ArtistRole.MAIN, 0));
        round(session, 10L, 1, active, dj, roundSong);

        gameSessionService.submitTitleArtistGuess(session.getId(), bystander.getUser().getId(),
                new TitleArtistGuessRequest("Queen", "Bohemian Rhapsody"));

        assertThat(bystander.getTokenCount()).isZero();
        ArgumentCaptor<Object> eventCaptor = ArgumentCaptor.forClass(Object.class);
        verify(eventPublisher, org.mockito.Mockito.atLeastOnce()).publishEvent(eventCaptor.capture());
        assertThat(eventCaptor.getAllValues().stream()
                .filter(GuessResultEvent.class::isInstance)
                .map(GuessResultEvent.class::cast)
                .map(event -> event.result().tokenAwarded()))
                .containsExactly(false);
    }

    @Test
    void aGuessResultGoesOnlyToTheGuessersOwnQueue() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player bystander = player(session, 3L, 2, PlayerStatus.ACTIVE);
        Song roundSong = song(200, "Bohemian Rhapsody", 1975, artist("Queen", ArtistRole.MAIN, 0));
        Round round = round(session, 10L, 1, active, dj, roundSong);

        gameSessionService.submitTitleArtistGuess(session.getId(), bystander.getUser().getId(),
                new TitleArtistGuessRequest("Queen", "Wrong Title"));

        GuessStateDTO expectedState = new GuessStateDTO(round.getId(), 1, 1, true, true, false, false);
        verify(eventPublisher).publishEvent(new GuessResultEvent(bystander.getUser().getUsername(), session.getId(),
                new GuessResultDTO(round.getId(), true, false, false, expectedState)));
    }

    @Test
    void aNewlyCorrectGuessIsBroadcastWithoutTheAnswer() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player bystander = player(session, 3L, 2, PlayerStatus.ACTIVE);
        Song roundSong = song(200, "Bohemian Rhapsody", 1975, artist("Queen", ArtistRole.MAIN, 0));
        Round round = round(session, 10L, 1, active, dj, roundSong);

        gameSessionService.submitTitleArtistGuess(session.getId(), bystander.getUser().getId(),
                new TitleArtistGuessRequest("Queen", ""));

        verify(eventPublisher).publishEvent(new SessionBroadcastEvent(SessionEventType.GUESS_CORRECT, session.getId(),
                new CorrectGuessDTO(round.getId(), bystander.getId(), bystander.getDisplayName(), true, false, 1, 0, bystander.getTokenCount())));
    }

    @Test
    void aWrongGuessIsNotBroadcast() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player bystander = player(session, 3L, 2, PlayerStatus.ACTIVE);
        Song roundSong = song(200, "Bohemian Rhapsody", 1975, artist("Queen", ArtistRole.MAIN, 0));
        round(session, 10L, 1, active, dj, roundSong);

        gameSessionService.submitTitleArtistGuess(session.getId(), bystander.getUser().getId(),
                new TitleArtistGuessRequest("ABBA", "Dancing Queen"));

        verify(eventPublisher, never()).publishEvent(any(SessionBroadcastEvent.class));
    }

    private Round openBettingRound(GameSession session, Player active, Player dj) {
        anchorCard(active, song(100, "Active Anchor", 1990));
        Round round = round(session, 10L, 1, active, dj, song(200, "Round Song", 2000));
        round.setStatus(RoundStatus.BETTING);
        round.setPlacedPosition(1);
        round.setPlacementCorrect(true);
        return round;
    }

    @Test
    void theActivePlayerAndTheDjCannotSkipBetting() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player bettor = player(session, 3L, 2, PlayerStatus.ACTIVE);
        bettor.setTokenCount(1);
        Round round = openBettingRound(session, active, dj);

        assertThatThrownBy(() -> gameSessionService.skipBetting(session.getId(), active.getUser().getId()))
                .isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> gameSessionService.skipBetting(session.getId(), dj.getUser().getId()))
                .isInstanceOf(AccessDeniedException.class);
        assertThat(round.getStatus()).isEqualTo(RoundStatus.BETTING);
    }

    @Test
    void oneBettorSkippingKeepsTheWindowOpenForAnotherTokenHolder() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player firstBettor = player(session, 3L, 2, PlayerStatus.ACTIVE);
        Player secondBettor = player(session, 4L, 3, PlayerStatus.ACTIVE);
        firstBettor.setTokenCount(1);
        secondBettor.setTokenCount(1);
        Round round = openBettingRound(session, active, dj);

        gameSessionService.skipBetting(session.getId(), firstBettor.getUser().getId());

        assertThat(round.getStatus()).isEqualTo(RoundStatus.BETTING);
        assertThat(round.getBettingSkippedPlayerIds()).containsExactly(firstBettor.getId());
    }

    @Test
    void theWindowClosesOnceEveryTokenHolderHasSkipped() {
        GameSession session = session(DjMode.ROTATING, 10);
        Player active = player(session, 1L, 0, PlayerStatus.ACTIVE);
        Player dj = player(session, 2L, 1, PlayerStatus.ACTIVE);
        Player firstBettor = player(session, 3L, 2, PlayerStatus.ACTIVE);
        Player secondBettor = player(session, 4L, 3, PlayerStatus.ACTIVE);
        Player bettorWithoutAToken = player(session, 5L, 4, PlayerStatus.ACTIVE);
        firstBettor.setTokenCount(1);
        secondBettor.setTokenCount(1);
        Round round = openBettingRound(session, active, dj);

        gameSessionService.skipBetting(session.getId(), firstBettor.getUser().getId());
        gameSessionService.skipBetting(session.getId(), secondBettor.getUser().getId());

        assertThat(bettorWithoutAToken.getTokenCount()).isZero();
        assertThat(round.getStatus()).isEqualTo(RoundStatus.SCORED);
    }

    private List<Integer> savedRoundNumbers() {
        org.mockito.ArgumentCaptor<Round> captor = org.mockito.ArgumentCaptor.forClass(Round.class);
        verify(roundRepository, org.mockito.Mockito.atLeast(0)).save(captor.capture());
        return captor.getAllValues().stream().map(Round::getRoundNumber).toList();
    }

    private void advanceAfterRevealHold(Round scoredRound) {
        gameSessionService.advanceRoundEffect(scoredRound.getId(), scoredRound.getScoredAt());
    }

    @AfterEach
    void clearAuthenticationAndStagedPools() {
        SecurityContextHolder.clearContext();
    }

    private User user(long id, String username) {
        User user = new User();
        user.setId(id);
        user.setUsername(username);
        user.setRole(Role.USER);
        return user;
    }

    private void authenticateAs(User user) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(new UserPrincipal(user), null, null));
    }

    private Member memberOf(Group group, User user, boolean admin, Instant joinedAt) {
        Member member = new Member();
        member.setId(user.getId() + 100);
        member.setUser(user);
        member.setDisplayName(user.getUsername());
        member.setAvatarUrl("avatar.png");
        member.setAdmin(admin);
        member.setConnected(true);
        member.setJoinedAt(joinedAt);
        group.addMember(member);
        return member;
    }

    private Group groupWithTwoConnectedMembers() {
        Group group = new Group();
        group.setId(GROUP_ID);
        group.setDjMode(DjMode.ROTATING);
        group.setWinConditionCardCount(5);
        Instant joinedAt = Instant.now();
        memberOf(group, user(ADMIN_ID, "admin-user"), true, joinedAt);
        memberOf(group, user(OTHER_ID, "other-user"), false, joinedAt.plusSeconds(1));
        authenticateAs(user(ADMIN_ID, "admin-user"));
        return group;
    }

    private List<Long> catalogPool(int songCount) {
        List<Long> songIds = new ArrayList<>();
        for (long songId = FIRST_CATALOG_SONG_ID; songId < FIRST_CATALOG_SONG_ID + songCount; songId++) {
            catalogSong(songId, "video-" + songId);
            songIds.add(songId);
        }
        return songIds;
    }

    private Song catalogSong(long id, String youtubeId) {
        Song song = song(id, "Song " + id, 2000, artist("Artist " + id, ArtistRole.MAIN, 0));
        song.setYoutubeId(youtubeId);
        return song;
    }

    // Collides with FIRST_CATALOG_SONG_ID under normalizedKey.
    private Song duplicateOfFirstCatalogSong() {
        Song duplicate = song(DUPLICATE_CATALOG_SONG_ID, "Song " + FIRST_CATALOG_SONG_ID, 2000,
                artist("Artist " + FIRST_CATALOG_SONG_ID, ArtistRole.MAIN, 0));
        duplicate.setYoutubeId("video-duplicate");
        return duplicate;
    }

    private List<Long> remainingQueue(GameSession session) {
        return session.getSongQueue().subList(session.getNextQueuePosition(), session.getSongQueue().size());
    }

    private Set<Long> playedSongIds(GameSession session) {
        Set<Long> playedIds = new HashSet<>();
        session.getPlayers().forEach(player ->
                player.getTimeline().forEach(card -> playedIds.add(card.getSong().getId())));
        playedIds.addAll(session.getSongQueue());
        return playedIds;
    }

    private List<Long> playedOrder(GameSession session) {
        List<Long> order = new ArrayList<>();
        session.getPlayers().stream()
                .sorted(Comparator.comparingInt(Player::getTurnOrder))
                .forEach(player -> player.getTimeline().forEach(card -> order.add(card.getSong().getId())));
        order.addAll(session.getSongQueue());
        return order;
    }

    @Test
    void generateDifficultySetMapsScoredSongsToPreviews() {
        Group group = groupWithTwoConnectedMembers();
        when(groupRepository.findById(GROUP_ID)).thenReturn(Optional.of(group));
        Song song = song(11L, "Song 11", 1999, artist("Artist 11", ArtistRole.MAIN, 0));
        ScoredSong scored = new ScoredSong(song, 0.2, DifficultyTier.EASY);
        when(difficultySelector.selectInternationalForGroup(List.of(ADMIN_ID, OTHER_ID), DifficultyTier.EASY, 1))
                .thenReturn(List.of(scored));

        List<GeneratedSongPreviewDTO> previews =
                gameSessionService.generateDifficultySet(GROUP_ID, new GenerateDifficultySetRequest(DifficultyTier.EASY, 1));

        assertThat(previews)
                .containsExactly(new GeneratedSongPreviewDTO(11L, "Song 11", List.of("Artist 11"), 1999));
    }

    @Test
    void generateDifficultySetRejectsNonAdmin() {
        Group group = groupWithTwoConnectedMembers();
        when(groupRepository.findById(GROUP_ID)).thenReturn(Optional.of(group));
        authenticateAs(user(OTHER_ID, "other-user"));

        assertThatThrownBy(() -> gameSessionService.generateDifficultySet(
                        GROUP_ID, new GenerateDifficultySetRequest(DifficultyTier.EASY, 3)))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void generateDifficultySetConflictsWhenTheCatalogFallsShort() {
        Group group = groupWithTwoConnectedMembers();
        when(groupRepository.findById(GROUP_ID)).thenReturn(Optional.of(group));
        Song song = song(11L, "Song 11", 1999, artist("Artist 11", ArtistRole.MAIN, 0));
        when(difficultySelector.selectInternationalForGroup(List.of(ADMIN_ID, OTHER_ID), DifficultyTier.EASY, 3))
                .thenReturn(List.of(new ScoredSong(song, 0.2, DifficultyTier.EASY)));

        assertThatThrownBy(() -> gameSessionService.generateDifficultySet(
                        GROUP_ID, new GenerateDifficultySetRequest(DifficultyTier.EASY, 3)))
                .isInstanceOf(ConflictException.class);
    }

    @Test
    void startSessionWithSongsStagesThePoolAndDelegatesLocking() {
        Group group = groupWithTwoConnectedMembers();
        when(groupRepository.findByIdForUpdate(GROUP_ID)).thenReturn(Optional.of(group));
        List<Long> songIds = catalogPool(STARTABLE_POOL_SIZE);

        gameSessionService.startSessionWithSongs(GROUP_ID, new StartSessionWithSongsRequest(songIds));

        verify(groupSessionStateService).beginAudioCheck(GROUP_ID);
        assertThat(group.getStagedSongIds()).containsExactlyElementsOf(songIds);
    }

    @Test
    void startSessionWithSongsRejectsUnknownSongIds() {
        Group group = groupWithTwoConnectedMembers();
        when(groupRepository.findByIdForUpdate(GROUP_ID)).thenReturn(Optional.of(group));

        assertThatThrownBy(() -> gameSessionService.startSessionWithSongs(
                        GROUP_ID, new StartSessionWithSongsRequest(List.of(99L))))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThat(group.getStagedSongIds()).isEmpty();
    }

    @Test
    void startSessionWithSongsRejectsAShortPool() {
        Group group = groupWithTwoConnectedMembers();
        when(groupRepository.findByIdForUpdate(GROUP_ID)).thenReturn(Optional.of(group));
        List<Long> oneSongShort = catalogPool(STARTABLE_POOL_SIZE - 1);

        assertThatThrownBy(() -> gameSessionService.startSessionWithSongs(
                        GROUP_ID, new StartSessionWithSongsRequest(oneSongShort)))
                .isInstanceOf(ConflictException.class);
        assertThat(group.getStagedSongIds()).isEmpty();
    }

    @Test
    void startSessionWithSongsRejectsNonAdmin() {
        Group group = groupWithTwoConnectedMembers();
        when(groupRepository.findByIdForUpdate(GROUP_ID)).thenReturn(Optional.of(group));
        authenticateAs(user(OTHER_ID, "other-user"));

        assertThatThrownBy(() -> gameSessionService.startSessionWithSongs(
                        GROUP_ID, new StartSessionWithSongsRequest(List.of(11L, 12L, 13L))))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void startSessionWithSongsDiscardsThePoolWhenLockingFails() {
        Group group = groupWithTwoConnectedMembers();
        when(groupRepository.findByIdForUpdate(GROUP_ID)).thenReturn(Optional.of(group));
        List<Long> songIds = catalogPool(STARTABLE_POOL_SIZE);
        doThrow(new ConflictException("Group already locked")).when(groupSessionStateService).beginAudioCheck(GROUP_ID);

        assertThatThrownBy(() -> gameSessionService.startSessionWithSongs(
                        GROUP_ID, new StartSessionWithSongsRequest(songIds)))
                .isInstanceOf(ConflictException.class);
        assertThat(group.getStagedSongIds()).isEmpty();
    }

    @Test
    void fixedModeStartsWithTheChosenDjAndTheNextPlayerActive() {
        Group group = groupWithTwoConnectedMembers();
        group.setDjMode(DjMode.FIXED);
        Long otherMemberId = group.getMembers().stream()
                .filter(member -> member.getUser().getId().equals(OTHER_ID))
                .map(Member::getId)
                .findFirst()
                .orElseThrow();
        group.setFixedDjMemberId(otherMemberId);
        when(groupRepository.findById(GROUP_ID)).thenReturn(Optional.of(group));
        group.getStagedSongIds().addAll(catalogPool(STARTABLE_POOL_SIZE));

        GameSession session = gameSessionService.startSession(GROUP_ID);

        org.mockito.ArgumentCaptor<Round> roundCaptor = org.mockito.ArgumentCaptor.forClass(Round.class);
        verify(roundRepository).save(roundCaptor.capture());
        Round firstRound = roundCaptor.getValue();
        assertThat(firstRound.getDjPlayer().getDisplayName()).isEqualTo("other-user");
        assertThat(firstRound.getActivePlayer().getDisplayName()).isEqualTo("admin-user");
        assertThat(session.getFixedDjPlayerId()).isEqualTo(firstRound.getDjPlayer().getId());
    }

    @Test
    void fixedModeFallsBackToTheEarliestMemberWithoutAChosenDj() {
        Group group = groupWithTwoConnectedMembers();
        group.setDjMode(DjMode.FIXED);
        when(groupRepository.findById(GROUP_ID)).thenReturn(Optional.of(group));
        group.getStagedSongIds().addAll(catalogPool(STARTABLE_POOL_SIZE));

        GameSession session = gameSessionService.startSession(GROUP_ID);

        org.mockito.ArgumentCaptor<Round> roundCaptor = org.mockito.ArgumentCaptor.forClass(Round.class);
        verify(roundRepository).save(roundCaptor.capture());
        Round firstRound = roundCaptor.getValue();
        assertThat(firstRound.getDjPlayer().getDisplayName()).isEqualTo("admin-user");
        assertThat(firstRound.getActivePlayer().getDisplayName()).isEqualTo("other-user");
    }

    @Test
    void startSelectsPreparedTierUsingOnlyTheCurrentlyConnectedPlayers() {
        Group group = groupWithTwoConnectedMembers();
        group.setDifficultyTier(DifficultyTier.HARD);
        Member disconnected = memberOf(group, user(DISCONNECTED_USER_ID, "disconnected"), false, Instant.now());
        disconnected.setConnected(false);
        when(groupRepository.findById(GROUP_ID)).thenReturn(Optional.of(group));
        List<Song> prepared = new ArrayList<>(catalogPool(PREPARED_POOL_SIZE).stream().map(songsById::get).toList());
        when(difficultySelector.selectPreparedInternational(DifficultyTier.HARD, PREPARED_POOL_SIZE)).thenReturn(prepared);

        GameSession session = gameSessionService.startSession(GROUP_ID);

        assertThat(session.getDifficultyTier()).isEqualTo(DifficultyTier.HARD);
        assertThat(session.getPlayers()).hasSize(2);
        verify(difficultySelector).selectPreparedInternational(DifficultyTier.HARD, PREPARED_POOL_SIZE);
    }

    @Test
    void startSessionUsesAStagedPoolInsteadOfGroupPlaylists() {
        Group group = groupWithTwoConnectedMembers();
        when(groupRepository.findById(GROUP_ID)).thenReturn(Optional.of(group));
        group.getStagedSongIds().addAll(catalogPool(STARTABLE_POOL_SIZE));

        GameSession session = gameSessionService.startSession(GROUP_ID);

        assertThat(session.getPlayers()).hasSize(2);
        assertThat(session.getPlayers().get(0).getTimeline()).hasSize(1);
        assertThat(remainingQueue(session)).hasSize(STARTABLE_POOL_SIZE - 3);
        assertThat(session.getCurrentRoundNumber()).isEqualTo(1);
        assertThat(session.getCurrentGameRoundNumber()).isEqualTo(1);
        assertThat(session.getPlayers()).allSatisfy(player -> assertThat(player.getTokenCount()).isEqualTo(2));
    }

    @Test
    void startCustomSessionFromPlaylistUsesAccessibleSongs() {
        Group group = groupWithTwoConnectedMembers();
        when(groupRepository.findByIdForUpdate(GROUP_ID)).thenReturn(Optional.of(group));
        Playlist playlist = new Playlist();
        List<Long> songIds = catalogPool(STARTABLE_POOL_SIZE);
        songIds.forEach(songId -> playlist.getSongs().add(songsById.get(songId)));
        when(playlistRepository.findById(CUSTOM_PLAYLIST_ID)).thenReturn(Optional.of(playlist));

        gameSessionService.startCustomSession(GROUP_ID, new StartCustomSessionRequest(CUSTOM_PLAYLIST_ID, null));

        verify(playlistAccessService).requireRead(eq(playlist), any(User.class));
        verify(groupSessionStateService).beginAudioCheck(GROUP_ID);
        assertThat(group.getStagedSongIds()).containsExactlyElementsOf(songIds);
    }

    @Test
    void startCustomSessionRejectsBothSourcesAtOnce() {
        Group group = groupWithTwoConnectedMembers();
        when(groupRepository.findByIdForUpdate(GROUP_ID)).thenReturn(Optional.of(group));

        assertThatThrownBy(() -> gameSessionService.startCustomSession(
                        GROUP_ID, new StartCustomSessionRequest(CUSTOM_PLAYLIST_ID, PASTED_PLAYLIST_LINK)))
                .isInstanceOfSatisfying(ResponseStatusException.class, exception ->
                        assertThat(exception.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
    }

    @Test
    void startCustomSessionRejectsMissingSources() {
        Group group = groupWithTwoConnectedMembers();
        when(groupRepository.findByIdForUpdate(GROUP_ID)).thenReturn(Optional.of(group));

        assertThatThrownBy(() -> gameSessionService.startCustomSession(
                        GROUP_ID, new StartCustomSessionRequest(null, "  ")))
                .isInstanceOfSatisfying(ResponseStatusException.class, exception ->
                        assertThat(exception.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
    }

    @Test
    void startCustomSessionFromLinkSkipsVideosWithNoCatalogSong() {
        Group group = groupWithTwoConnectedMembers();
        when(groupRepository.findByIdForUpdate(GROUP_ID)).thenReturn(Optional.of(group));
        lenient().when(songRepository.findByYoutubeId(anyString())).thenReturn(List.of());
        List<Long> songIds = catalogPool(STARTABLE_POOL_SIZE);
        List<String> pastedVideoIds = new ArrayList<>();
        for (Long songId : songIds) {
            when(songRepository.findByYoutubeId("video-" + songId)).thenReturn(List.of(songsById.get(songId)));
            pastedVideoIds.add("video-" + songId);
        }
        pastedVideoIds.add("unknown-video");
        when(playlistExpansionService.expandPlaylist(PASTED_PLAYLIST_LINK)).thenReturn(pastedVideoIds);

        gameSessionService.startCustomSession(GROUP_ID, new StartCustomSessionRequest(null, PASTED_PLAYLIST_LINK));

        verify(groupSessionStateService).beginAudioCheck(GROUP_ID);
        assertThat(group.getStagedSongIds()).containsExactlyElementsOf(songIds);
    }

    @Test
    void startCustomSessionFromLinkConflictsWhenNothingMatchesTheCatalog() {
        Group group = groupWithTwoConnectedMembers();
        when(groupRepository.findByIdForUpdate(GROUP_ID)).thenReturn(Optional.of(group));
        lenient().when(songRepository.findByYoutubeId(anyString())).thenReturn(List.of());
        when(playlistExpansionService.expandPlaylist(PASTED_PLAYLIST_LINK)).thenReturn(List.of("unknown-video"));

        assertThatThrownBy(() -> gameSessionService.startCustomSession(
                        GROUP_ID, new StartCustomSessionRequest(null, PASTED_PLAYLIST_LINK)))
                .isInstanceOf(ConflictException.class);
        assertThat(group.getStagedSongIds()).isEmpty();
    }

    @Test
    void startSessionDeduplicatesTheStagedCustomPool() {
        Group group = groupWithTwoConnectedMembers();
        when(groupRepository.findById(GROUP_ID)).thenReturn(Optional.of(group));
        List<Long> songIds = catalogPool(STARTABLE_POOL_SIZE);
        songIds.add(duplicateOfFirstCatalogSong().getId());
        group.getStagedSongIds().addAll(songIds);

        GameSession session = gameSessionService.startSession(GROUP_ID);

        assertThat(remainingQueue(session)).hasSize(STARTABLE_POOL_SIZE - 3);
        assertThat(playedSongIds(session)).doesNotContain(DUPLICATE_CATALOG_SONG_ID);
    }

    @Test
    void startSessionDeduplicatesThePreparedDifficultyPool() {
        Group group = groupWithTwoConnectedMembers();
        group.setDifficultyTier(DifficultyTier.HARD);
        when(groupRepository.findById(GROUP_ID)).thenReturn(Optional.of(group));
        List<Song> prepared = new ArrayList<>(catalogPool(PREPARED_POOL_SIZE).stream().map(songsById::get).toList());
        prepared.add(duplicateOfFirstCatalogSong());
        when(difficultySelector.selectPreparedInternational(DifficultyTier.HARD, PREPARED_POOL_SIZE)).thenReturn(prepared);

        GameSession session = gameSessionService.startSession(GROUP_ID);

        assertThat(remainingQueue(session)).hasSize(PREPARED_POOL_SIZE - 3);
        assertThat(playedSongIds(session)).doesNotContain(DUPLICATE_CATALOG_SONG_ID);
    }

    @Test
    void consecutiveStartsOnTheSameGroupShuffleIntoDifferentOrders() {
        Group group = groupWithTwoConnectedMembers();
        when(groupRepository.findById(GROUP_ID)).thenReturn(Optional.of(group));
        List<Long> songIds = catalogPool(STARTABLE_POOL_SIZE);

        group.getStagedSongIds().addAll(songIds);
        List<Long> firstOrder = playedOrder(gameSessionService.startSession(GROUP_ID));

        group.getStagedSongIds().addAll(songIds);
        List<Long> secondOrder = playedOrder(gameSessionService.startSession(GROUP_ID));

        assertThat(firstOrder).isNotEqualTo(secondOrder);
    }

    @Test
    void startingASessionWritesNoPlaylist() {
        Group group = groupWithTwoConnectedMembers();
        when(groupRepository.findById(GROUP_ID)).thenReturn(Optional.of(group));
        group.getStagedSongIds().addAll(catalogPool(STARTABLE_POOL_SIZE));

        gameSessionService.startSession(GROUP_ID);

        verify(playlistRepository, never()).save(any(Playlist.class));
    }
}
