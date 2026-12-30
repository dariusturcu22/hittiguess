package org.dariusturcu.backend.session;

import org.dariusturcu.backend.service.AdmissionGuards;
import org.dariusturcu.backend.service.InviteCodeGenerator;
import org.dariusturcu.backend.websocket.GroupEventType;
import org.dariusturcu.backend.websocket.GroupBroadcastEvent;
import org.dariusturcu.backend.websocket.SessionEventType;
import org.dariusturcu.backend.websocket.SessionBroadcastEvent;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.test.context.event.ApplicationEvents;
import org.dariusturcu.backend.model.group.CreateGroupRequest;
import org.dariusturcu.backend.model.group.DjMode;
import org.dariusturcu.backend.model.group.Group;
import org.dariusturcu.backend.model.group.GroupDetailDTO;
import org.dariusturcu.backend.model.group.AudioCheckStatus;
import org.dariusturcu.backend.model.group.GroupStatus;
import org.dariusturcu.backend.model.group.PlayMode;
import org.dariusturcu.backend.model.group.JoinGroupRequest;
import org.dariusturcu.backend.model.group.UpdateGroupSettingsRequest;
import org.dariusturcu.backend.model.mapper.GroupMapper;
import org.dariusturcu.backend.model.mapper.PlaylistMapper;
import org.dariusturcu.backend.model.mapper.SessionMapper;
import org.dariusturcu.backend.model.mapper.SongMapper;
import org.dariusturcu.backend.model.playlist.Playlist;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.GameSessionDTO;
import org.dariusturcu.backend.model.session.PlaceCardRequest;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.PlayerStatus;
import org.dariusturcu.backend.model.session.Round;
import org.dariusturcu.backend.model.session.RoundTiming;
import org.dariusturcu.backend.model.session.RoundStatus;
import org.dariusturcu.backend.model.session.SessionResultsDTO;
import org.dariusturcu.backend.model.song.ArtistRole;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.song.SongArtist;
import org.dariusturcu.backend.model.user.AuthProvider;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.BetRepository;
import org.dariusturcu.backend.scheduling.DeadlineDispatcher;
import org.dariusturcu.backend.scheduling.GameDeadlineReader;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.dariusturcu.backend.repository.GroupRepository;
import org.dariusturcu.backend.repository.GuessRepository;
import org.dariusturcu.backend.repository.MemberRepository;
import org.dariusturcu.backend.repository.PlayerRepository;
import org.dariusturcu.backend.repository.PlaylistMembershipRepository;
import org.dariusturcu.backend.repository.PlaylistRepository;
import org.dariusturcu.backend.repository.RoundRepository;
import org.dariusturcu.backend.repository.SongRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.UserPrincipal;
import org.dariusturcu.backend.service.GameSessionService;
import org.dariusturcu.backend.service.PlacementPreviewGate;
import org.dariusturcu.backend.service.GameSongList;
import org.dariusturcu.backend.service.GroupService;
import org.dariusturcu.backend.service.PlaylistAccessService;
import org.dariusturcu.backend.service.PlaylistExpansionService;
import org.dariusturcu.backend.difficulty.DifficultyBand;
import org.dariusturcu.backend.difficulty.SongDifficultyScorer;
import org.dariusturcu.backend.service.SessionResultsStore;
import org.dariusturcu.backend.repository.StoredSessionResultsRepository;
import tools.jackson.databind.json.JsonMapper;
import org.dariusturcu.backend.difficulty.DifficultyTunedSongSelector;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.persistence.autoconfigure.EntityScan;
import org.springframework.boot.security.oauth2.client.autoconfigure.OAuth2ClientAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.web.client.RestClient;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Exercises session lifecycle, results export, purge, and disconnect timers against
 * Postgres. Tests run the deadline dispatcher as of a later time to fire stored deadlines.
 */
@Testcontainers
@SpringBootTest(classes = GameSessionLifecycleIntegrationTest.JpaTestConfig.class)
@Transactional
@RecordApplicationEvents
class GameSessionLifecycleIntegrationTest {

    @Autowired
    private ApplicationEvents applicationEvents;

    private static final int MAX_ROUNDS_BEFORE_GIVING_UP = 30;
    private static final int MAX_DISPATCH_PASSES = 20;
    private static final Duration ROUND_STEPS_HORIZON = RoundTiming.LOCK_IN_COUNTDOWN
            .plus(RoundTiming.BETTING_WINDOW).plus(RoundTiming.REVEAL_HOLD);
    private static final Duration DJ_GRACE_HORIZON = Duration.ofSeconds(11);
    private static final Duration AUTO_ABANDON_HORIZON = Duration.ofMinutes(11);
    private static final int DEFAULT_WIN_CONDITION_CARD_COUNT = 5;
    private static final int SONG_COUNT_HEADROOM = 3;
    private static final long RETRY_INTERVAL_MILLIS = 2_000L;
    private static final long IDLE_INTERVAL_SECONDS = 1_800L;

    @org.springframework.context.annotation.Import({org.dariusturcu.backend.history.HistoryDataSourceConfig.class, org.dariusturcu.backend.history.GameHistoryService.class, SessionFlowTestConfig.class})
    @Configuration
    @EnableAutoConfiguration(exclude = OAuth2ClientAutoConfiguration.class)
    @EntityScan("org.dariusturcu.backend.model")
    @EnableJpaRepositories(basePackageClasses = GroupRepository.class)
    static class JpaTestConfig {
        @Bean
        SongMapper songMapper() {
            return new SongMapper();
        }

        @Bean
        PlaylistMapper playlistMapper(PlaylistRepository playlistRepository) {
            return new PlaylistMapper(null, playlistRepository);
        }

        @Bean
        GroupMapper groupMapper(PlaylistMapper playlistMapper) {
            return new GroupMapper(playlistMapper);
        }

        @Bean
        PlaylistAccessService playlistAccessService(PlaylistMembershipRepository playlistMembershipRepository) {
            return new PlaylistAccessService(playlistMembershipRepository);
        }

        @Bean
        SessionMapper sessionMapper(BetRepository betRepository) {
            return new SessionMapper(betRepository);
        }

        @Bean
        SessionResultsStore sessionResultsStore(StoredSessionResultsRepository storedSessionResultsRepository) {
            return new SessionResultsStore(storedSessionResultsRepository, JsonMapper.builder().build());
        }


        @Bean
        DifficultyTunedSongSelector difficultySelector() {
            return new DifficultyTunedSongSelector(
                    org.mockito.Mockito.mock(org.dariusturcu.backend.difficulty.PreparedDifficultyService.class));
        }

        @Bean
        PlaylistExpansionService playlistExpansionService() {
            return org.mockito.Mockito.mock(PlaylistExpansionService.class);
        }

        @Bean
        GameDeadlineReader gameDeadlineReader(RoundRepository roundRepository,
                GameSessionRepository gameSessionRepository, PlayerRepository playerRepository) {
            return new GameDeadlineReader(roundRepository, gameSessionRepository, playerRepository);
        }

        @Bean
        DeadlineDispatcher deadlineDispatcher(GameDeadlineReader gameDeadlineReader,
                GameSessionService gameSessionService) {
            return new DeadlineDispatcher(gameDeadlineReader, gameSessionService,
                    org.mockito.Mockito.mock(org.springframework.scheduling.TaskScheduler.class),
                    RETRY_INTERVAL_MILLIS, IDLE_INTERVAL_SECONDS);
        }



    }

    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("pgvector/pgvector:pg18");

    @DynamicPropertySource
    static void configureDataSource(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
        registry.add("spring.flyway.enabled", () -> false);
    }

    @BeforeAll
    static void migrate() throws SQLException {
        Flyway.configure()
                .dataSource(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword())
                .load()
                .migrate();
    }

    @Autowired
    private DeadlineDispatcher deadlineDispatcher;
    @Autowired
    private GameDeadlineReader gameDeadlineReader;
    @Autowired
    private GroupService groupService;
    @Autowired
    private GameSessionService gameSessionService;
    @Autowired
    private org.dariusturcu.backend.service.SessionPresenceService sessionPresenceService;
    @Autowired
    private SessionMapper sessionMapper;
    @Autowired
    private GroupRepository groupRepository;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private PlaylistRepository playlistRepository;
    @Autowired
    private SongRepository songRepository;
    @Autowired
    private GameSessionRepository gameSessionRepository;
    @Autowired
    private PlayerRepository playerRepository;
    @Autowired
    private RoundRepository roundRepository;
    @Autowired
    private org.dariusturcu.backend.history.GameHistoryService history;
    @Autowired
    private SessionResultsStore resultsStore;

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    private User persistUser(String username) {
        User user = new User();
        user.setUsername(username);
        user.setRole(Role.USER);
        user.setAuthProvider(AuthProvider.LOCAL);
        user.setImageUrl(username + "-avatar.png");
        return userRepository.save(user);
    }

    private void authenticateAs(User user) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(new UserPrincipal(user), null, null));
    }

    private Song persistSong(Playlist playlist, User addedBy, int releaseYear, String title) {
        Song song = new Song();
        song.setTitle(title);
        song.setReleaseYear(releaseYear);
        song.setYoutubeId("yt-" + releaseYear);
        playlist.addSong(song);
        song.setAddedBy(addedBy);
        Song savedSong = songRepository.save(song);

        SongArtist artist = new SongArtist();
        artist.setSong(savedSong);
        artist.setName("Artist " + releaseYear);
        artist.setRole(ArtistRole.MAIN);
        artist.setDisplayOrder(0);
        savedSong.getArtists().add(artist);
        return songRepository.save(savedSong);
    }

    @Test
    void fullSessionLifecycleFromStartThroughWinConditionToPurgedState() {
        User admin = persistUser("session-lifecycle-admin");
        User playerTwo = persistUser("session-lifecycle-player-two");

        authenticateAs(admin);
        GroupDetailDTO createdGroup = groupService.createGroup(new CreateGroupRequest(null, null));
        authenticateAs(playerTwo);
        groupService.joinGroup(new JoinGroupRequest(createdGroup.inviteCode(), null, null, null));

        Playlist playlist = new Playlist();
        playlist.setName("Lifecycle Playlist");
        playlist.setColor("112233");
        playlist.setInviteCode("lifecycle-playlist-" + System.nanoTime());
        playlist.setOwner(admin);
        Playlist savedPlaylist = playlistRepository.save(playlist);
        int lifecycleSongCount = 2 * DEFAULT_WIN_CONDITION_CARD_COUNT * SONG_COUNT_HEADROOM;
        for (int songIndex = 0; songIndex < lifecycleSongCount; songIndex++) {
            persistSong(savedPlaylist, admin, 1950 + songIndex, "Song " + songIndex);
        }

        authenticateAs(admin);
        int minimumWinConditionCardCount = 5;
        groupService.updateGroupSettings(createdGroup.id(), new UpdateGroupSettingsRequest(
                Set.of(savedPlaylist.getId()), DjMode.ROTATING, minimumWinConditionCardCount, null));

        groupService.startGameSession(createdGroup.id());

        GameSession session = gameSessionRepository.findByGroupId(createdGroup.id()).orElseThrow();
        assertThat(session.getPlayers()).hasSize(2);
        assertThat(session.getPlayers()).allSatisfy(player -> assertThat(player.getTimeline()).hasSize(1));

        Long groupId = createdGroup.id();
        Long sessionId = session.getId();
        int roundsPlayed = 0;
        while (gameSessionRepository.findById(sessionId).isPresent() && roundsPlayed < MAX_ROUNDS_BEFORE_GIVING_UP) {
            GameSession currentSession = gameSessionRepository.findById(sessionId).orElseThrow();
            Round currentRound = roundRepository.findTopBySessionOrderByRoundNumberDesc(currentSession).orElseThrow();
            Player activePlayer = currentRound.getActivePlayer();
            int roundSongReleaseYear = currentRound.getSong().getReleaseYear();
            int correctPosition = (int) activePlayer.getTimeline().stream()
                    .filter(card -> card.getReleaseYear() < roundSongReleaseYear)
                    .count();
            gameSessionService.lockInPlacement(sessionId, activePlayer.getUser().getId(), new PlaceCardRequest(correctPosition));
            dispatchStoredDeadlinesWithin(ROUND_STEPS_HORIZON);
            roundsPlayed++;
        }

        assertThat(gameSessionRepository.findById(sessionId)).isEmpty();
        assertThat(playerRepository.findAll()).isEmpty();
        assertThat(roundRepository.findAll()).isEmpty();

        Optional<SessionResultsDTO> results = resultsStore.get(groupId).map(SessionResultsStore.PlayedResults::results);
        assertThat(results).isPresent();
        assertThat(results.get().cardCountRanking()).hasSize(2);
        assertThat(results.get().cardCountRanking().get(0).cardCount()).isEqualTo(minimumWinConditionCardCount);
        assertThat(results.get().cardCountRanking()).allSatisfy(ranked -> {
            assertThat(ranked.cardCount()).isEqualTo(minimumWinConditionCardCount);
            assertThat(ranked.rank()).isEqualTo(1);
        });
        assertThat(results.get().mostArtistsGuessed()).hasSize(2);
        assertThat(results.get().mostTitlesGuessed()).hasSize(2);
        var participantUserId = resultsStore.get(groupId).orElseThrow().playerUserIds().iterator().next();
        assertThat(history.export(participantUserId)).hasSize(1);
        assertThat(history.export(participantUserId).getFirst().participants()).hasSize(2);

        Group groupAfter = groupRepository.findById(groupId).orElseThrow();
        assertThat(groupAfter.getStatus()).isEqualTo(GroupStatus.OPEN);
        assertThat(groupAfter.getExpiresAt()).isAfter(Instant.now());

        assertThat(applicationEvents.stream(SessionBroadcastEvent.class)
                .filter(event -> event.type() == SessionEventType.SESSION_ENDED))
                .singleElement()
                .satisfies(event -> assertThat(((SessionResultsDTO) event.payload()).groupId()).isEqualTo(groupId));
        assertThat(applicationEvents.stream(GroupBroadcastEvent.class)
                .filter(event -> event.type() == GroupEventType.GAME_SESSION_ENDED))
                .hasSize(1);
    }

    @Test
    void roomModeStartsWithoutAudioCheckAndPlaysWithoutSharesOrPauses() {
        User admin = persistUser("room-admin-" + System.nanoTime());
        authenticateAs(admin);
        GroupDetailDTO createdGroup = groupService.createGroup(new CreateGroupRequest(null, null));
        User otherPlayer = persistUser("room-player-" + System.nanoTime());
        authenticateAs(otherPlayer);
        groupService.joinGroup(new JoinGroupRequest(createdGroup.inviteCode(), null, null, null));

        authenticateAs(admin);
        groupService.reportAudioCapability(createdGroup.id(), false);
        authenticateAs(otherPlayer);
        groupService.reportAudioCapability(createdGroup.id(), false);

        Playlist playlist = new Playlist();
        playlist.setName("Room Playlist");
        playlist.setColor("334455");
        playlist.setInviteCode("room-playlist-" + System.nanoTime());
        playlist.setOwner(admin);
        Playlist savedPlaylist = playlistRepository.save(playlist);
        int startableSongCount = 2 * DEFAULT_WIN_CONDITION_CARD_COUNT * SONG_COUNT_HEADROOM;
        for (int songIndex = 0; songIndex < startableSongCount; songIndex++) {
            persistSong(savedPlaylist, admin, 1970 + songIndex, "Room Song " + songIndex);
        }

        authenticateAs(admin);
        GroupDetailDTO updated = groupService.updateGroupSettings(createdGroup.id(),
                new UpdateGroupSettingsRequest(Set.of(savedPlaylist.getId()), DjMode.ROTATING, 5, null, null, PlayMode.ROOM));
        assertThat(updated.playMode()).isEqualTo(PlayMode.ROOM);

        GroupDetailDTO started = gameSessionService.beginAudioCheck(createdGroup.id());

        assertThat(started.status()).isEqualTo(GroupStatus.LOCKED);
        assertThat(started.playMode()).isEqualTo(PlayMode.ROOM);
        assertThat(groupRepository.findById(createdGroup.id()).orElseThrow().getStatus()).isEqualTo(GroupStatus.LOCKED);
        assertThat(applicationEvents.stream(GroupBroadcastEvent.class)
                .filter(event -> event.type() == GroupEventType.AUDIO_CHECK_STARTED)).isEmpty();
        assertThat(applicationEvents.stream(GroupBroadcastEvent.class)
                .filter(event -> event.type() == GroupEventType.GAME_SESSION_STARTED)).hasSize(1);

        GameSession session = gameSessionRepository.findByGroupId(createdGroup.id()).orElseThrow();
        assertThat(session.getPlayMode()).isEqualTo(PlayMode.ROOM);
        assertThat(session.getPausedAt()).isNull();
        assertThat(session.getPlayers()).allSatisfy(player -> {
            assertThat(player.isCanDj()).isFalse();
            assertThat(player.getAudioStatus()).isNull();
            assertThat(player.getAudioCaptureId()).isNull();
        });

        Round round = firstRound(session);
        GameSessionDTO snapshot = sessionMapper.toSessionDTO(session, round);
        assertThat(snapshot.playMode()).isEqualTo(PlayMode.ROOM);
        assertThat(snapshot.audioRequiredPlayerIds()).isEmpty();
        assertThat(snapshot.pausedForPlayerIds()).isEmpty();

        Player dj = round.getDjPlayer();
        gameSessionService.disconnectPlayer(session.getId(), dj.getUser().getId());
        dispatchStoredDeadlinesWithin(DJ_GRACE_HORIZON);
        assertThat(gameSessionRepository.findById(session.getId()).orElseThrow().getPausedAt()).isNull();
        gameSessionService.reconnectPlayer(session.getId(), dj.getUser().getId());

        Player activePlayer = round.getActivePlayer();
        int correctPosition = (int) activePlayer.getTimeline().stream()
                .filter(card -> card.getReleaseYear() < round.getSong().getReleaseYear())
                .count();
        gameSessionService.lockInPlacement(session.getId(), activePlayer.getUser().getId(),
                new PlaceCardRequest(correctPosition));
        dispatchStoredDeadlinesWithin(ROUND_STEPS_HORIZON);

        assertThat(roundRepository.findById(round.getId()).orElseThrow().getStatus()).isEqualTo(RoundStatus.SCORED);
        assertThat(gameSessionRepository.findById(session.getId()).orElseThrow().getPausedAt()).isNull();
    }

    @Test
    void bettingWindowIsSkippedEntirelyWhenNoPlayerHoldsAToken() {
        GameSession session = startTwoPlayerRotatingSession("betting-skip");
        Round initialRound = firstRound(session);
        Long initialRoundId = initialRound.getId();
        Player activePlayer = initialRound.getActivePlayer();

        gameSessionService.lockInPlacement(session.getId(), activePlayer.getUser().getId(),
                new PlaceCardRequest(activePlayer.getTimeline().size()));
        dispatchStoredDeadlinesWithin(ROUND_STEPS_HORIZON);

        Round scoredRound = roundRepository.findById(initialRoundId).orElseThrow();
        assertThat(scoredRound.getStatus()).isEqualTo(RoundStatus.SCORED);
        assertThat(scoredRound.getBets()).isEmpty();
    }

    @Test
    void autoAbandonPurgesTheSessionWithNoResultsWhenEveryPlayerDisconnects() {
        GameSession session = startRotatingSession("auto-abandon", 3);
        Long groupId = session.getGroupId();
        Long sessionId = session.getId();
        Long activeUserId = firstRound(session).getActivePlayer().getUser().getId();

        java.util.List<Long> playerUserIds = session.getPlayers().stream()
                .map(player -> player.getUser().getId())
                .sorted(java.util.Comparator.comparing(userId -> userId.equals(activeUserId)))
                .toList();
        for (Long userId : playerUserIds) {
            gameSessionService.disconnectPlayer(sessionId, userId);
        }
        assertThat(gameSessionRepository.findById(sessionId)).isPresent();

        dispatchStoredDeadlinesWithin(AUTO_ABANDON_HORIZON);

        assertThat(gameSessionRepository.findById(sessionId)).isEmpty();
        assertThat(resultsStore.get(groupId)).isEmpty();
        assertThat(groupRepository.findById(groupId).orElseThrow().getStatus()).isEqualTo(GroupStatus.OPEN);
    }

    @Test
    void anAbandonDeadlineFromBeforeAReconnectDoesNotEndTheSession() {
        GameSession session = startRotatingSession("abandon-after-reconnect", 3);
        Long sessionId = session.getId();
        java.util.List<Long> playerUserIds = session.getPlayers().stream().map(player -> player.getUser().getId()).toList();
        for (Long userId : playerUserIds) {
            gameSessionService.disconnectPlayer(sessionId, userId);
        }
        gameSessionService.reconnectPlayer(sessionId, playerUserIds.getFirst());

        dispatchStoredDeadlinesWithin(AUTO_ABANDON_HORIZON);

        assertThat(gameSessionRepository.findById(sessionId)).isPresent();
        assertThat(gameSessionRepository.findById(sessionId).orElseThrow().getZeroConnectedSince()).isNull();
    }

    @Test
    void anExpiredPlacementDeadlineScoresTheRoundAndKeepsThePlayerInTheGame() {
        GameSession session = startRotatingSession("placement-deadline", 3);
        Round round = firstRound(session);
        round.setPlacementEndsAt(Instant.now().minusSeconds(1));
        roundRepository.save(round);

        dispatchStoredDeadlinesWithin(Duration.ZERO);

        Round scoredRound = roundRepository.findById(round.getId()).orElseThrow();
        assertThat(scoredRound.getStatus()).isEqualTo(RoundStatus.SCORED);
        assertThat(scoredRound.getPlacementCorrect()).isFalse();
        assertThat(playerRepository.findById(round.getActivePlayer().getId()).orElseThrow().getStatus())
                .isEqualTo(PlayerStatus.ACTIVE);
    }

    @Test
    void aDisconnectedActivePlayerIsAutoSkippedAndStaysInTheGame() {
        // Uses three players so two remain after timeout and the session advances instead of ending.
        GameSession session = startRotatingSession("disconnect-timeout", 3);
        Round round = firstRound(session);
        Player activePlayer = round.getActivePlayer();
        Long sessionId = session.getId();
        Long activeUserId = activePlayer.getUser().getId();

        gameSessionService.disconnectPlayer(sessionId, activeUserId);
        gameSessionService.turnTimeoutEffect(activePlayer.getId());

        Player afterTimeout = playerRepository.findById(activePlayer.getId()).orElseThrow();
        assertThat(afterTimeout.getStatus()).isEqualTo(PlayerStatus.ACTIVE);
        Round afterTimeoutRound = roundRepository.findById(round.getId()).orElseThrow();
        assertThat(afterTimeoutRound.getStatus()).isEqualTo(RoundStatus.SCORED);
        assertThat(afterTimeoutRound.getPlacementCorrect()).isFalse();

        gameSessionService.reconnectPlayer(sessionId, activeUserId);
        Player afterReconnect = playerRepository.findById(activePlayer.getId()).orElseThrow();
        assertThat(afterReconnect.isConnected()).isTrue();
        assertThat(afterReconnect.getStatus()).isEqualTo(PlayerStatus.ACTIVE);
    }

    @Test
    void aPlayerWhoLeavesAfterLockingAPlacementStillScores() {
        GameSession session = startRotatingSession("leave-after-lock", 3);
        Round round = firstRound(session);
        Player activePlayer = round.getActivePlayer();
        Long sessionId = session.getId();
        int initialCardCount = activePlayer.getTimeline().size();
        int correctPosition = (int) activePlayer.getTimeline().stream()
                .filter(card -> card.getReleaseYear() < round.getSong().getReleaseYear())
                .count();
        gameSessionService.lockInPlacement(sessionId, activePlayer.getUser().getId(),
                new PlaceCardRequest(correctPosition));

        gameSessionService.leavePlayer(sessionId, activePlayer.getUser().getId());

        Round lockedRound = roundRepository.findById(round.getId()).orElseThrow();
        assertThat(lockedRound.getStatus()).isEqualTo(RoundStatus.COUNTDOWN);
        assertThat(lockedRound.getPlacedPosition()).isEqualTo(correctPosition);
        assertThat(lockedRound.getPlacementCorrect()).isTrue();

        dispatchStoredDeadlinesWithin(ROUND_STEPS_HORIZON);

        Round scoredRound = roundRepository.findById(round.getId()).orElseThrow();
        assertThat(scoredRound.getStatus()).isEqualTo(RoundStatus.SCORED);
        assertThat(scoredRound.getPlacementCorrect()).isTrue();
        Player afterScoring = playerRepository.findById(activePlayer.getId()).orElseThrow();
        assertThat(afterScoring.getStatus()).isEqualTo(PlayerStatus.LEFT);
        assertThat(afterScoring.getTimeline()).hasSize(initialCardCount + 1);
    }

    @Test
    void aDisconnectedRequiredDjPausesTheSession() {
        GameSession session = startRotatingSession("disconnect-dj", 3);
        Round round = firstRound(session);
        Player dj = round.getDjPlayer();

        gameSessionService.disconnectPlayer(session.getId(), dj.getUser().getId());
        assertThat(gameSessionRepository.findById(session.getId()).orElseThrow().getPausedAt()).isNull();
        dispatchStoredDeadlinesWithin(DJ_GRACE_HORIZON);

        Player afterDisconnect = playerRepository.findById(dj.getId()).orElseThrow();
        assertThat(afterDisconnect.getAudioStatus()).isEqualTo(AudioCheckStatus.NOT_SHARED);
        GameSession afterSession = gameSessionRepository.findById(session.getId()).orElseThrow();
        assertThat(afterSession.getPausedAt()).isNotNull();
    }
    @Test
    void theFirstDjIsAPlayerWhoseBrowserCanCaptureAudio() {
        GameSession session = startRotatingSession("capable-dj", 3, Set.of(1));
        Round round = firstRound(session);

        assertThat(round.getDjPlayer().isCanDj()).isTrue();
        assertThat(round.getDjPlayer().getId()).isNotEqualTo(round.getActivePlayer().getId());
        assertThat(session.getPlayers().stream().filter(player -> !player.isCanDj()).count()).isEqualTo(1);
    }

    @Test
    void whenNoOtherPlayerCanCaptureAudioTheNextPlayerStillTakesTheDjRole() {
        GameSession session = startRotatingSession("no-capable-dj", 2, Set.of(1));
        Round round = firstRound(session);

        assertThat(round.getDjPlayer().isCanDj()).isFalse();
        assertThat(round.getDjPlayer().getId()).isNotEqualTo(round.getActivePlayer().getId());
    }

    @Test
    void aPlayerWhoIsNeitherActiveNorDjCanLeaveAndTheGameContinuesWithoutThem() {
        GameSession session = startRotatingSession("leave-bystander", 3);
        Round round = firstRound(session);
        Player bystander = bystanderOf(session, round);

        gameSessionService.leavePlayer(session.getId(), bystander.getUser().getId());

        assertThat(playerRepository.findById(bystander.getId()).orElseThrow().getStatus()).isEqualTo(PlayerStatus.LEFT);
        assertThat(gameSessionRepository.findById(session.getId())).isPresent();
        assertThat(roundRepository.findById(round.getId()).orElseThrow().getDjPlayer().getId())
                .isEqualTo(round.getDjPlayer().getId());
    }

    @Test
    void whenTheDjLeavesBeforeTheRevealAnotherPlayerTakesOverTheRound() {
        GameSession session = startRotatingSession("leave-dj", 3);
        Round round = firstRound(session);
        Player leavingDj = round.getDjPlayer();
        Player expectedReplacement = bystanderOf(session, round);

        gameSessionService.leavePlayer(session.getId(), leavingDj.getUser().getId());

        Round afterLeave = roundRepository.findById(round.getId()).orElseThrow();
        assertThat(afterLeave.getDjPlayer().getId()).isEqualTo(expectedReplacement.getId());
        assertThat(afterLeave.getStatus()).isNotEqualTo(RoundStatus.SCORED);
        assertThat(playerRepository.findById(leavingDj.getId()).orElseThrow().getStatus()).isEqualTo(PlayerStatus.LEFT);
    }

    @Test
    void theGameEndsWhenALeaveLeavesFewerThanTwoPlayers() {
        GameSession session = startTwoPlayerRotatingSession("leave-too-few");
        Long sessionId = session.getId();
        Long groupId = session.getGroupId();
        Player leaver = session.getPlayers().getFirst();

        gameSessionService.leavePlayer(sessionId, leaver.getUser().getId());

        assertThat(gameSessionRepository.findById(sessionId)).isEmpty();
        assertThat(groupRepository.findById(groupId).orElseThrow().getStatus()).isEqualTo(GroupStatus.OPEN);
    }

    @Test
    void leavingTwiceChangesNothingTheSecondTime() {
        GameSession session = startRotatingSession("leave-twice", 3);
        Player bystander = bystanderOf(session, firstRound(session));

        gameSessionService.leavePlayer(session.getId(), bystander.getUser().getId());
        gameSessionService.leavePlayer(session.getId(), bystander.getUser().getId());

        assertThat(gameSessionRepository.findById(session.getId())).isPresent();
    }

    @Test
    void leavingTheGameMarksThePlayerLeftAndRemovesTheirGroupMembership() {
        GameSession session = startRotatingSession("leave-game", 3);
        Player bystander = bystanderOf(session, firstRound(session));
        Long userId = bystander.getUser().getId();

        gameSessionService.leaveGame(session.getId(), userId);

        assertThat(playerRepository.findById(bystander.getId()).orElseThrow().getStatus()).isEqualTo(PlayerStatus.LEFT);
        assertThat(groupRepository.findById(session.getGroupId()).orElseThrow().getMembers())
                .noneMatch(member -> member.getUser().getId().equals(userId));
    }

    @Test
    void leavingTheGameWhenTooFewPlayersRemainStillRemovesGroupMembership() {
        GameSession session = startTwoPlayerRotatingSession("leave-game-end");
        Long userId = session.getPlayers().getFirst().getUser().getId();

        gameSessionService.leaveGame(session.getId(), userId);

        assertThat(gameSessionRepository.findById(session.getId())).isEmpty();
        assertThat(groupRepository.findById(session.getGroupId()).orElseThrow().getMembers())
                .noneMatch(member -> member.getUser().getId().equals(userId));
    }

    @Test
    void aFixedDjIsLeftOutOfResultsAndHistoryIncludingOneWhoTookTheRoleOverWithoutATurn() {
        User admin = persistUser("fixed-dj-admin-" + System.nanoTime());
        authenticateAs(admin);
        GroupDetailDTO createdGroup = groupService.createGroup(new CreateGroupRequest(null, null));
        for (int playerIndex = 0; playerIndex < 3; playerIndex++) {
            authenticateAs(persistUser("fixed-dj-player-" + playerIndex + "-" + System.nanoTime()));
            groupService.joinGroup(new JoinGroupRequest(createdGroup.inviteCode(), null, null, null));
        }
        Playlist playlist = new Playlist();
        playlist.setName("Fixed DJ Playlist");
        playlist.setColor("556677");
        playlist.setInviteCode("fixed-dj-playlist-" + System.nanoTime());
        playlist.setOwner(admin);
        Playlist savedPlaylist = playlistRepository.save(playlist);
        int fixedDjSongCount = 4 * DEFAULT_WIN_CONDITION_CARD_COUNT * SONG_COUNT_HEADROOM;
        for (int songIndex = 0; songIndex < fixedDjSongCount; songIndex++) {
            persistSong(savedPlaylist, admin, 1960 + songIndex, "Fixed DJ Song " + songIndex);
        }
        authenticateAs(admin);
        Long adminMemberId = createdGroup.members().getFirst().id();
        groupService.updateGroupSettings(createdGroup.id(), new UpdateGroupSettingsRequest(
                Set.of(savedPlaylist.getId()), DjMode.FIXED, 5, adminMemberId, null, PlayMode.ROOM));
        gameSessionService.beginAudioCheck(createdGroup.id());

        GameSession session = gameSessionRepository.findByGroupId(createdGroup.id()).orElseThrow();
        Long sessionId = session.getId();
        gameSessionService.leaveGame(sessionId, admin.getId());

        GameSession afterHandover = gameSessionRepository.findById(sessionId).orElseThrow();
        Long newDjUserId = afterHandover.getPlayers().stream()
                .filter(player -> player.getId().equals(afterHandover.getFixedDjPlayerId()))
                .findFirst()
                .orElseThrow()
                .getUser()
                .getId();
        int roundsPlayed = 0;
        while (gameSessionRepository.findById(sessionId).isPresent() && roundsPlayed < MAX_ROUNDS_BEFORE_GIVING_UP) {
            Round currentRound = firstRound(gameSessionRepository.findById(sessionId).orElseThrow());
            Player activePlayer = currentRound.getActivePlayer();
            int releaseYear = currentRound.getSong().getReleaseYear();
            int correctPosition = (int) activePlayer.getTimeline().stream()
                    .filter(card -> card.getReleaseYear() < releaseYear)
                    .count();
            gameSessionService.lockInPlacement(sessionId, activePlayer.getUser().getId(), new PlaceCardRequest(correctPosition));
            dispatchStoredDeadlinesWithin(ROUND_STEPS_HORIZON);
            roundsPlayed++;
        }

        SessionResultsStore.PlayedResults played = resultsStore.get(createdGroup.id()).orElseThrow();
        assertThat(played.results().cardCountRanking()).hasSize(2);
        assertThat(played.results().mostArtistsGuessed()).hasSize(2);
        assertThat(played.results().mostTitlesGuessed()).hasSize(2);
        assertThat(played.playerUserIds()).contains(admin.getId(), newDjUserId);
        assertThat(history.export(admin.getId())).isEmpty();
        assertThat(history.export(newDjUserId)).isEmpty();
    }

    @Test
    void theAdminRemovingTheActivePlayerTakesThemOutOfTheGameAndShutsThemOut() {
        GameSession session = startRotatingSession("remove-active", 3);
        Round round = firstRound(session);
        User admin = groupRepository.findById(session.getGroupId()).orElseThrow().getAdmin().orElseThrow().getUser();
        Player removed = round.getActivePlayer().getUser().getId().equals(admin.getId())
                ? bystanderOf(session, round) : round.getActivePlayer();

        removeAsAdmin(session, admin, removed);

        assertThat(playerRepository.findById(removed.getId()).orElseThrow().getStatus()).isEqualTo(PlayerStatus.LEFT);
        assertThat(playerRepository.existsBySessionIdAndUserId(session.getId(), removed.getUser().getId())).isFalse();
        assertThat(playerRepository.existsBySessionIdAndUserId(session.getId(), admin.getId())).isTrue();
        assertThat(gameSessionRepository.findById(session.getId())).isPresent();
    }

    @Test
    void theAdminRemovingTheOnlyOtherPlayerEndsTheGame() {
        GameSession session = startTwoPlayerRotatingSession("remove-too-few");
        Long sessionId = session.getId();
        User admin = groupRepository.findById(session.getGroupId()).orElseThrow().getAdmin().orElseThrow().getUser();
        Player removed = session.getPlayers().stream()
                .filter(player -> !player.getUser().getId().equals(admin.getId()))
                .findFirst()
                .orElseThrow();

        removeAsAdmin(session, admin, removed);

        assertThat(gameSessionRepository.findById(sessionId)).isEmpty();
    }

    // The listener runs after commit, which a rolled back test never reaches, so it is called here.
    private void removeAsAdmin(GameSession session, User admin, Player removed) {
        Long removedUserId = removed.getUser().getId();
        Long memberId = groupRepository.findById(session.getGroupId()).orElseThrow().getMembers().stream()
                .filter(member -> member.getUser().getId().equals(removedUserId))
                .findFirst()
                .orElseThrow()
                .getId();
        authenticateAs(admin);
        groupService.removeMember(session.getGroupId(), memberId);
        new org.dariusturcu.backend.service.MemberRemovalListener(
                org.mockito.Mockito.mock(org.dariusturcu.backend.service.GuestService.class),
                sessionPresenceService, gameSessionRepository)
                .onMemberRemoved(new org.dariusturcu.backend.websocket.GroupMemberRemovedEvent(session.getGroupId(), removedUserId));
    }

    private void dispatchStoredDeadlinesWithin(Duration horizon) {
        Instant dispatchTime = Instant.now().plus(horizon);
        for (int pass = 0; pass < MAX_DISPATCH_PASSES
                && gameDeadlineReader.pendingTransitions().stream().anyMatch(transition -> transition.isDue(dispatchTime));
                pass++) {
            deadlineDispatcher.dispatchDueTransitions(dispatchTime);
        }
    }

    private Player bystanderOf(GameSession session, Round round) {
        return session.getPlayers().stream()
                .filter(candidate -> !candidate.getId().equals(round.getActivePlayer().getId())
                        && !candidate.getId().equals(round.getDjPlayer().getId()))
                .findFirst()
                .orElseThrow();
    }

    private Round firstRound(GameSession session) {
        return roundRepository.findTopBySessionOrderByRoundNumberDesc(session).orElseThrow();
    }

    private GameSession startTwoPlayerRotatingSession(String label) {
        return startRotatingSession(label, 2);
    }

    private GameSession startRotatingSession(String label, int playerCount) {
        return startRotatingSession(label, playerCount, Set.of());
    }

    private GameSession startRotatingSession(String label, int playerCount, Set<Integer> incapablePlayerIndexes) {
        User admin = persistUser(label + "-admin-" + System.nanoTime());

        authenticateAs(admin);
        GroupDetailDTO createdGroup = groupService.createGroup(new CreateGroupRequest(null, null));

        for (int playerIndex = 1; playerIndex < playerCount; playerIndex++) {
            User otherPlayer = persistUser(label + "-player-" + playerIndex + "-" + System.nanoTime());
            authenticateAs(otherPlayer);
            groupService.joinGroup(new JoinGroupRequest(createdGroup.inviteCode(), null, null, null));
            if (incapablePlayerIndexes.contains(playerIndex)) {
                groupService.reportAudioCapability(createdGroup.id(), false);
            }
        }

        Playlist playlist = new Playlist();
        playlist.setName(label + " Playlist");
        playlist.setColor("445566");
        playlist.setInviteCode(label + "-playlist-" + System.nanoTime());
        playlist.setOwner(admin);
        Playlist savedPlaylist = playlistRepository.save(playlist);
        int startableSongCount = playerCount * DEFAULT_WIN_CONDITION_CARD_COUNT * SONG_COUNT_HEADROOM;
        for (int songIndex = 0; songIndex < startableSongCount; songIndex++) {
            persistSong(savedPlaylist, admin, 1960 + songIndex, label + " Song " + songIndex);
        }

        authenticateAs(admin);
        groupService.updateGroupSettings(createdGroup.id(), new UpdateGroupSettingsRequest(
                Set.of(savedPlaylist.getId()), DjMode.ROTATING, 5, null, null, PlayMode.REMOTE));
        groupService.startGameSession(createdGroup.id());

        return gameSessionRepository.findByGroupId(createdGroup.id()).orElseThrow();
    }
}
