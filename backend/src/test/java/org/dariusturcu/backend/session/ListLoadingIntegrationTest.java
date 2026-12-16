package org.dariusturcu.backend.session;

import org.dariusturcu.backend.service.AdmissionGuards;
import org.dariusturcu.backend.service.InviteCodeGenerator;
import org.dariusturcu.backend.difficulty.AggregateBaselinePredictor;
import org.dariusturcu.backend.difficulty.DifficultyBand;
import org.dariusturcu.backend.difficulty.DifficultyTunedSongSelector;
import org.dariusturcu.backend.difficulty.GroupDifficultyStrategy;
import org.dariusturcu.backend.difficulty.PreparedDifficultyService;
import org.dariusturcu.backend.difficulty.SongDifficultyScorer;
import org.dariusturcu.backend.model.group.CreateGroupRequest;
import org.dariusturcu.backend.model.group.DjMode;
import org.dariusturcu.backend.model.group.GroupDetailDTO;
import org.dariusturcu.backend.model.group.JoinGroupRequest;
import org.dariusturcu.backend.model.group.UpdateGroupSettingsRequest;
import org.dariusturcu.backend.model.mapper.GroupMapper;
import org.dariusturcu.backend.model.mapper.PlaylistMapper;
import org.dariusturcu.backend.model.mapper.SessionMapper;
import org.dariusturcu.backend.model.mapper.SongMapper;
import org.dariusturcu.backend.model.playlist.Playlist;
import org.dariusturcu.backend.model.playlist.PlaylistDetailDTO;
import org.dariusturcu.backend.model.playlist.PlaylistSongPageDTO;
import org.dariusturcu.backend.model.playlist.PlaylistMembership;
import org.dariusturcu.backend.model.playlist.PublicPlaylistFilter;
import org.dariusturcu.backend.model.playlist.PublicPlaylistPageDTO;
import org.dariusturcu.backend.model.playlist.PublicPlaylistSummaryDTO;
import org.dariusturcu.backend.model.playlist.SavedPlaylist;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.PlaceCardRequest;
import org.dariusturcu.backend.model.session.Round;
import org.dariusturcu.backend.model.session.RoundStatus;
import org.dariusturcu.backend.model.song.ArtistRole;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.song.SongArtist;
import org.dariusturcu.backend.model.song.SongArtistDTO;
import org.dariusturcu.backend.model.song.SongDTO;
import org.dariusturcu.backend.model.user.AuthProvider;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.BetRepository;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.dariusturcu.backend.repository.GroupRepository;
import org.dariusturcu.backend.repository.GuessRepository;
import org.dariusturcu.backend.repository.MemberRepository;
import org.dariusturcu.backend.repository.PlayerRepository;
import org.dariusturcu.backend.repository.PlaylistMembershipRepository;
import org.dariusturcu.backend.repository.PlaylistRepository;
import org.dariusturcu.backend.repository.RoundRepository;
import org.dariusturcu.backend.repository.SavedPlaylistRepository;
import org.dariusturcu.backend.repository.SongRepository;
import org.dariusturcu.backend.repository.StoredSessionResultsRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.UserPrincipal;
import org.dariusturcu.backend.service.GameSessionService;
import org.dariusturcu.backend.service.GameSessionStartListener;
import org.dariusturcu.backend.service.GameSongList;
import org.dariusturcu.backend.service.GroupService;
import org.dariusturcu.backend.service.PlacementPreviewGate;
import org.dariusturcu.backend.service.PlaylistAccessService;
import org.dariusturcu.backend.service.PlaylistExpansionService;
import org.dariusturcu.backend.service.PlaylistService;
import org.dariusturcu.backend.service.SessionResultsStore;

import jakarta.persistence.EntityManagerFactory;
import org.flywaydb.core.Flyway;
import org.hibernate.SessionFactory;
import org.hibernate.engine.spi.SessionFactoryImplementor;
import org.hibernate.stat.CollectionStatistics;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.persistence.autoconfigure.EntityScan;
import org.springframework.boot.security.oauth2.client.autoconfigure.OAuth2ClientAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import tools.jackson.databind.json.JsonMapper;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Pins how much long lists cost: one turn with a large song pool, one page of public playlists,
 * and the single join row behind a song removal.
 */
@Testcontainers
@SpringBootTest(classes = ListLoadingIntegrationTest.JpaTestConfig.class)
class ListLoadingIntegrationTest {

    private static final int LARGE_POOL_SIZE = 500;
    private static final int SMALL_POOL_SIZE = 20;
    private static final int PLAYER_COUNT = 2;
    private static final int WIN_CONDITION_CARD_COUNT = 5;
    // One shared year makes every placement correct, so both turns write the same rows.
    private static final int SHARED_RELEASE_YEAR = 1990;
    private static final long TURN_STATEMENT_LIMIT = 60;
    private static final int PUBLIC_PLAYLIST_COUNT = 5;
    private static final int PAGE_SIZE = 2;
    private static final int PREVIEW_SONG_COUNT = 4;
    private static final int SONGS_PER_PUBLIC_PLAYLIST = 6;
    private static final long PAGE_STATEMENT_LIMIT = 8;
    private static final int CONFIGURED_JDBC_BATCH_SIZE = 50;
    private static final String LEADING_ARTIST_NAME = "Leading artist";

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
        PlaylistMapper playlistMapper(SongMapper songMapper, PlaylistRepository playlistRepository) {
            return new PlaylistMapper(songMapper, playlistRepository);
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
        PlacementPreviewGate placementPreviewGate() {
            return new PlacementPreviewGate();
        }

        @Bean
        GroupService groupService(GroupRepository groupRepository, MemberRepository memberRepository,
                                  GameSessionRepository gameSessionRepository, PlaylistRepository playlistRepository,
                                  GroupMapper groupMapper, ApplicationEventPublisher eventPublisher,
                                  PlaylistAccessService playlistAccessService) {
            return new GroupService(groupRepository, memberRepository, gameSessionRepository, playlistRepository,
                    groupMapper, eventPublisher, playlistAccessService, AdmissionGuards.unlimited(gameSessionRepository), new InviteCodeGenerator());
        }

        @Bean
        GameSessionService gameSessionService(
                GameSessionRepository gameSessionRepository, PlayerRepository playerRepository,
                RoundRepository roundRepository, GuessRepository guessRepository, BetRepository betRepository,
                GroupRepository groupRepository, SongRepository songRepository, PlaylistRepository playlistRepository,
                GroupService groupService, PlaylistAccessService playlistAccessService,
                SessionMapper sessionMapper, SessionResultsStore resultsStore,
                ApplicationEventPublisher eventPublisher, PlacementPreviewGate placementPreviewGate) {
            DifficultyTunedSongSelector difficultySelector = new DifficultyTunedSongSelector(
                    Mockito.mock(PreparedDifficultyService.class), songRepository, roundRepository,
                    new SongDifficultyScorer(), new DifficultyBand(), new GroupDifficultyStrategy(),
                    new AggregateBaselinePredictor());
            return new GameSessionService(gameSessionRepository, playerRepository, roundRepository, guessRepository,
                    betRepository, groupRepository, songRepository, playlistRepository, groupService,
                    playlistAccessService, Mockito.mock(PlaylistExpansionService.class), difficultySelector,
                    sessionMapper, resultsStore, eventPublisher, new GameSongList(), placementPreviewGate, AdmissionGuards.unlimited(gameSessionRepository));
        }

        @Bean
        GameSessionStartListener gameSessionStartListener(GameSessionService gameSessionService) {
            return new GameSessionStartListener(gameSessionService);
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
        registry.add("spring.jpa.properties.hibernate.generate_statistics", () -> true);
    }

    @BeforeAll
    static void migrate() {
        Flyway.configure()
                .dataSource(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword())
                .load()
                .migrate();
    }

    @Autowired
    private EntityManagerFactory entityManagerFactory;
    @Autowired
    private TransactionTemplate transactionTemplate;
    @Autowired
    private JdbcTemplate jdbcTemplate;
    @Autowired
    private GroupService groupService;
    @Autowired
    private GameSessionService gameSessionService;
    @Autowired
    private PlaylistMapper playlistMapper;
    @Autowired
    private SongMapper songMapper;
    @Autowired
    private PlaylistAccessService playlistAccessService;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private SongRepository songRepository;
    @Autowired
    private PlaylistRepository playlistRepository;
    @Autowired
    private SavedPlaylistRepository savedPlaylistRepository;
    @Autowired
    private GameSessionRepository gameSessionRepository;
    @Autowired
    private RoundRepository roundRepository;

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    private record TurnCost(long statementCount, long queueCollectionWrites, long queueCollectionLoads) {
    }

    private record StartedGame(Long sessionId, int queuedSongCount) {
    }

    @Test
    void oneTurnCostsTheSameForALargeAndASmallSongPool() {
        StartedGame smallGame = startGame("small-pool", SMALL_POOL_SIZE);
        TurnCost smallPoolTurn = playOneTurn(smallGame);
        StartedGame largeGame = startGame("large-pool", LARGE_POOL_SIZE);

        TurnCost largePoolTurn = playOneTurn(largeGame);

        assertThat(largeGame.queuedSongCount()).isEqualTo(LARGE_POOL_SIZE - PLAYER_COUNT);
        assertThat(largePoolTurn.statementCount()).isEqualTo(smallPoolTurn.statementCount());
        assertThat(largePoolTurn.statementCount()).isLessThanOrEqualTo(TURN_STATEMENT_LIMIT);
        assertThat(largePoolTurn.queueCollectionLoads()).isZero();
        assertThat(largePoolTurn.queueCollectionWrites()).isZero();
        assertThat(queuedRowCount(largeGame.sessionId())).isEqualTo(LARGE_POOL_SIZE - PLAYER_COUNT);
        assertThat(nextQueuePosition(largeGame.sessionId())).isEqualTo(2);
    }

    @Test
    void aSessionStoredWithoutAQueuePositionStillDrawsFromTheFrontOfItsQueue() {
        StartedGame game = startGame("legacy-queue", SMALL_POOL_SIZE);
        jdbcTemplate.update("UPDATE game_sessions SET next_queue_position = NULL WHERE id = ?", game.sessionId());
        Long headSongId = jdbcTemplate.queryForObject(
                "SELECT song_id FROM game_session_song_queue WHERE session_id = ? ORDER BY queue_position LIMIT 1",
                Long.class, game.sessionId());
        int rowsBefore = queuedRowCount(game.sessionId());

        playOneTurn(game);

        assertThat(currentRoundSongId(game.sessionId())).isEqualTo(headSongId);
        assertThat(queuedRowCount(game.sessionId())).isEqualTo(rowsBefore - 1);
        assertThat(nextQueuePosition(game.sessionId())).isNull();
    }

    @Test
    void publicPlaylistsArePagedSearchedAndFilteredWithoutLoadingSongs() {
        String marker = "page" + System.nanoTime();
        User owner = persistUser(marker + "-owner");
        User viewer = persistUser(marker + "-viewer");
        List<Playlist> published = new ArrayList<>();
        for (int playlistIndex = 0; playlistIndex < PUBLIC_PLAYLIST_COUNT; playlistIndex++) {
            published.add(persistPlaylist(owner, marker + " mix " + playlistIndex, true,
                    persistSongs(marker + "-" + playlistIndex, SONGS_PER_PUBLIC_PLAYLIST)));
        }
        persistPlaylist(viewer, marker + " own", true, List.of());
        persistPlaylist(owner, marker + " private", false, List.of());
        Playlist joined = persistPlaylist(owner, marker + " joined", true, List.of());
        transactionTemplate.executeWithoutResult(status -> {
            Playlist managed = playlistRepository.findById(joined.getId()).orElseThrow();
            PlaylistMembership membership = new PlaylistMembership();
            membership.setUser(viewer);
            membership.setDisplayName(viewer.getUsername());
            membership.setJoinedAt(Instant.now());
            managed.addMembership(membership);
        });
        SavedPlaylist savedPlaylist = new SavedPlaylist();
        savedPlaylist.setUser(viewer);
        savedPlaylist.setPlaylist(published.getFirst());
        savedPlaylist.setSavedAt(Instant.now());
        savedPlaylistRepository.save(savedPlaylist);
        authenticateAs(viewer);
        PlaylistService playlistService = new PlaylistService(playlistRepository, songRepository, playlistMapper,
                null, null, null, null, null, null, null, null, null, null, new InviteCodeGenerator());

        statistics().clear();
        PublicPlaylistPageDTO firstPage = publicPage(playlistService, 0, marker, PublicPlaylistFilter.ALL);
        long statementCount = statistics().getPrepareStatementCount();
        long loadedSongs = statistics().getEntityStatistics(Song.class.getName()).getLoadCount();
        PublicPlaylistPageDTO lastPage = publicPage(playlistService, 2, marker, PublicPlaylistFilter.ALL);

        assertThat(statementCount).isLessThanOrEqualTo(PAGE_STATEMENT_LIMIT);
        assertThat(loadedSongs).isZero();
        assertThat(firstPage.totalElements()).isEqualTo(PUBLIC_PLAYLIST_COUNT);
        assertThat(firstPage.items()).extracting(PublicPlaylistSummaryDTO::id)
                .containsExactly(published.getFirst().getId(), published.get(1).getId());
        assertThat(firstPage.items().getFirst().songCount()).isEqualTo(SONGS_PER_PUBLIC_PLAYLIST);
        assertThat(firstPage.items().getFirst().previewYoutubeIds()).hasSize(PREVIEW_SONG_COUNT)
                .first().isEqualTo(marker + "-0-video-0");
        assertThat(firstPage.hasMore()).isTrue();
        assertThat(lastPage.items()).hasSize(1);
        assertThat(lastPage.hasMore()).isFalse();
        assertThat(publicPage(playlistService, 0, marker + " MIX 3", PublicPlaylistFilter.ALL).items())
                .extracting(PublicPlaylistSummaryDTO::id).containsExactly(published.get(3).getId());
        assertThat(publicPage(playlistService, 0, owner.getUsername(), PublicPlaylistFilter.ALL).totalElements())
                .isEqualTo(PUBLIC_PLAYLIST_COUNT);
        assertThat(publicPage(playlistService, 0, marker + " m_x", PublicPlaylistFilter.ALL).items()).isEmpty();
        assertThat(publicPage(playlistService, 0, marker, PublicPlaylistFilter.SAVED).items())
                .extracting(PublicPlaylistSummaryDTO::id).containsExactly(published.getFirst().getId());
        assertThat(publicPage(playlistService, 0, marker, PublicPlaylistFilter.NOT_SAVED).totalElements())
                .isEqualTo(PUBLIC_PLAYLIST_COUNT - 1);
    }

    @Test
    void playlistSongsArePagedAndSearchedAcrossEveryPage() {
        String marker = "songs" + System.nanoTime();
        User owner = persistUser(marker + "-owner");
        List<Song> persisted = persistSongs(marker, SMALL_POOL_SIZE);
        Playlist playlist = persistPlaylist(owner, marker, false, persisted);
        authenticateAs(owner);
        PlaylistService playlistService = playlistReadService();

        PlaylistSongPageDTO firstPage = songPage(playlistService, playlist, 0, "");
        PlaylistSongPageDTO lastPage = songPage(playlistService, playlist, SMALL_POOL_SIZE / PAGE_SIZE - 1, "");

        assertThat(firstPage.totalElements()).isEqualTo(SMALL_POOL_SIZE);
        assertThat(firstPage.items()).extracting(SongDTO::id)
                .containsExactly(persisted.getFirst().getId(), persisted.get(1).getId());
        assertThat(firstPage.items().getFirst().artists()).extracting(SongArtistDTO::name)
                .containsExactly(marker + " Artist 0");
        assertThat(firstPage.hasMore()).isTrue();
        assertThat(lastPage.items()).extracting(SongDTO::id).last().isEqualTo(persisted.getLast().getId());
        assertThat(lastPage.hasMore()).isFalse();
        assertThat(songPage(playlistService, playlist, 0, marker.toUpperCase() + " SONG 17").items())
                .extracting(SongDTO::id).containsExactly(persisted.get(17).getId());
        assertThat(songPage(playlistService, playlist, 0, "artist 19").items())
                .extracting(SongDTO::id).containsExactly(persisted.getLast().getId());
        assertThat(songPage(playlistService, playlist, 0, "Song 1").totalElements()).isEqualTo(11);
        assertThat(songPage(playlistService, playlist, 0, "%").totalElements()).isZero();
        assertThatThrownBy(() -> playlistService.getSongs(playlist.getId(), -1, PAGE_SIZE, ""))
                .isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> playlistService.getSongs(playlist.getId(), 0, 101, ""))
                .isInstanceOf(ResponseStatusException.class);
    }

    @Test
    void playlistDetailCanLeaveOutTheSongListAndStillCarriesItsFacts() {
        String marker = "facts" + System.nanoTime();
        User owner = persistUser(marker + "-owner");
        List<Song> persisted = persistSongs(marker, SMALL_POOL_SIZE);
        Playlist playlist = persistPlaylist(owner, marker, false, persisted);
        jdbcTemplate.update("UPDATE songs SET verification_status = 'MANUAL_ENTRY' WHERE id = ?", persisted.get(15).getId());
        jdbcTemplate.update("UPDATE songs SET verification_status = 'NEEDS_REVIEW', confidence = 'LOW' WHERE id = ?",
                persisted.get(7).getId());
        jdbcTemplate.update("UPDATE songs SET verification_status = 'NEEDS_REVIEW', confidence = 'high' WHERE id = ?",
                persisted.get(3).getId());
        authenticateAs(owner);
        PlaylistService playlistService = playlistReadService();

        statistics().clear();
        PlaylistDetailDTO withoutSongs = transactionTemplate.execute(status ->
                playlistService.getPlaylist(playlist.getId(), false));
        long loadedSongs = statistics().getEntityStatistics(Song.class.getName()).getLoadCount();
        PlaylistDetailDTO withSongs = transactionTemplate.execute(status ->
                playlistService.getPlaylist(playlist.getId(), true));

        assertThat(loadedSongs).isZero();
        assertThat(withoutSongs.songs()).isNull();
        assertThat(withSongs.songs()).hasSize(SMALL_POOL_SIZE);
        for (PlaylistDetailDTO detail : List.of(withoutSongs, withSongs)) {
            assertThat(detail.songCount()).isEqualTo(SMALL_POOL_SIZE);
            assertThat(detail.previewYoutubeIds()).hasSize(PREVIEW_SONG_COUNT).first().isEqualTo(marker + "-video-0");
            assertThat(detail.needsReviewCount()).isEqualTo(2);
            assertThat(detail.firstNeedsReviewSongId()).isEqualTo(persisted.get(7).getId());
        }
    }

    @Test
    void onlyAReaderOfThePlaylistGetsItsSongPages() {
        String marker = "access" + System.nanoTime();
        Playlist playlist = persistPlaylist(persistUser(marker + "-owner"), marker, false,
                persistSongs(marker, PAGE_SIZE));
        User stranger = persistUser(marker + "-stranger");
        User mutedMember = persistUser(marker + "-muted");
        User reader = persistUser(marker + "-reader");
        addMember(playlist, mutedMember, false);
        addMember(playlist, reader, true);
        PlaylistService playlistService = playlistReadService();

        authenticateAs(stranger);
        assertThatThrownBy(() -> songPage(playlistService, playlist, 0, ""))
                .isInstanceOf(AccessDeniedException.class);
        authenticateAs(mutedMember);
        assertThatThrownBy(() -> songPage(playlistService, playlist, 0, ""))
                .isInstanceOf(AccessDeniedException.class);
        authenticateAs(reader);
        assertThat(songPage(playlistService, playlist, 0, "").items()).hasSize(PAGE_SIZE);
    }

    private PlaylistService playlistReadService() {
        return new PlaylistService(playlistRepository, songRepository, playlistMapper, songMapper,
                playlistAccessService, null, null, null, null, null, null, null, null, new InviteCodeGenerator());
    }

    private PlaylistSongPageDTO songPage(PlaylistService playlistService, Playlist playlist, int page, String search) {
        return transactionTemplate.execute(status ->
                playlistService.getSongs(playlist.getId(), page, PAGE_SIZE, search));
    }

    private void addMember(Playlist playlist, User user, boolean canRead) {
        transactionTemplate.executeWithoutResult(status -> {
            Playlist managed = playlistRepository.findById(playlist.getId()).orElseThrow();
            PlaylistMembership membership = new PlaylistMembership();
            membership.setUser(user);
            membership.setDisplayName(user.getUsername());
            membership.setJoinedAt(Instant.now());
            membership.setCanRead(canRead);
            managed.addMembership(membership);
        });
    }

    @Test
    void removingOneSongDeletesOneJoinRow() {
        String marker = "unlink" + System.nanoTime();
        Playlist playlist = persistPlaylist(persistUser(marker + "-owner"), marker, false,
                persistSongs(marker, SMALL_POOL_SIZE));
        Long removedSongId = jdbcTemplate.queryForObject(
                "SELECT min(song_id) FROM song_playlists WHERE playlist_id = ?", Long.class, playlist.getId());

        statistics().clear();
        transactionTemplate.executeWithoutResult(status ->
                playlistRepository.unlinkSong(playlist.getId(), removedSongId));

        assertThat(statistics().getPrepareStatementCount()).isEqualTo(1);
        assertThat(playlistRepository.countSongs(playlist.getId())).isEqualTo(SMALL_POOL_SIZE - 1);
    }

    @Test
    void exportReadsSongsAndArtistsInOneStatement() {
        String marker = "export" + System.nanoTime();
        List<Song> persisted = persistSongs(marker, SMALL_POOL_SIZE);
        // Stored after the main artist but ordered before it.
        jdbcTemplate.update("INSERT INTO song_artists (song_id, name, role, display_order) VALUES (?, ?, 'MAIN', -1)",
                persisted.getFirst().getId(), LEADING_ARTIST_NAME);
        Playlist playlist = persistPlaylist(persistUser(marker + "-owner"), marker, false, persisted);

        statistics().clear();
        List<Song> songs = transactionTemplate.execute(status ->
                playlistRepository.findSongsWithArtists(playlist.getId()));

        assertThat(songs).hasSize(SMALL_POOL_SIZE);
        assertThat(songs.getFirst().getArtists()).extracting(SongArtist::getName)
                .containsExactly(LEADING_ARTIST_NAME, marker + " Artist 0");
        assertThat(statistics().getPrepareStatementCount()).isEqualTo(1);
    }

    @Test
    void jdbcBatchingIsOn() {
        assertThat(entityManagerFactory.unwrap(SessionFactoryImplementor.class)
                .getSessionFactoryOptions().getJdbcBatchSize()).isEqualTo(CONFIGURED_JDBC_BATCH_SIZE);
    }

    private PublicPlaylistPageDTO publicPage(PlaylistService playlistService, int page, String search,
                                             PublicPlaylistFilter filter) {
        return transactionTemplate.execute(status ->
                playlistService.getPublicPlaylists(page, PAGE_SIZE, search, filter));
    }

    private Statistics statistics() {
        return entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
    }

    private StartedGame startGame(String label, int poolSize) {
        String marker = label + System.nanoTime();
        User admin = persistUser(marker + "-admin");
        User playerTwo = persistUser(marker + "-player");
        authenticateAs(admin);
        GroupDetailDTO createdGroup = groupService.createGroup(new CreateGroupRequest(null, null));
        authenticateAs(playerTwo);
        groupService.joinGroup(new JoinGroupRequest(createdGroup.inviteCode(), null, null, null));
        Playlist playlist = persistPlaylist(admin, marker, false, persistSongs(marker, poolSize));
        authenticateAs(admin);
        groupService.updateGroupSettings(createdGroup.id(), new UpdateGroupSettingsRequest(
                Set.of(playlist.getId()), DjMode.ROTATING, WIN_CONDITION_CARD_COUNT, null));
        groupService.startGameSession(createdGroup.id());
        Long sessionId = gameSessionRepository.findByGroupId(createdGroup.id()).orElseThrow().getId();
        return new StartedGame(sessionId, queuedRowCount(sessionId));
    }

    // Runs a turn from placement to the next round, each step in its own transaction as in production.
    private TurnCost playOneTurn(StartedGame game) {
        Long roundId = currentRoundId(game.sessionId());
        Long activeUserId = jdbcTemplate.queryForObject("""
                SELECT player.user_id FROM rounds round JOIN players player ON player.id = round.active_player_id
                WHERE round.id = ?
                """, Long.class, roundId);
        statistics().clear();

        gameSessionService.lockInPlacement(game.sessionId(), activeUserId, new PlaceCardRequest(0));
        gameSessionService.startBettingWindowEffect(roundId);
        gameSessionService.revealEffect(roundId);
        gameSessionService.advanceRoundEffect(roundId);

        CollectionStatistics queueStatistics = statistics()
                .getCollectionStatistics(GameSession.class.getName() + ".songQueue");
        TurnCost cost = new TurnCost(statistics().getPrepareStatementCount(),
                queueStatistics.getUpdateCount() + queueStatistics.getRemoveCount()
                        + queueStatistics.getRecreateCount(),
                queueStatistics.getLoadCount() + queueStatistics.getFetchCount());
        Round nextRound = transactionTemplate.execute(status -> roundRepository
                .findTopBySessionOrderByRoundNumberDesc(
                        gameSessionRepository.findById(game.sessionId()).orElseThrow())
                .orElseThrow());
        assertThat(nextRound.getId()).isNotEqualTo(roundId);
        assertThat(nextRound.getStatus()).isEqualTo(RoundStatus.AWAITING_PLACEMENT);
        return cost;
    }

    private Long currentRoundId(Long sessionId) {
        return jdbcTemplate.queryForObject(
                "SELECT id FROM rounds WHERE session_id = ? ORDER BY round_number DESC LIMIT 1",
                Long.class, sessionId);
    }

    private Long currentRoundSongId(Long sessionId) {
        return jdbcTemplate.queryForObject("SELECT song_id FROM rounds WHERE id = ?", Long.class,
                currentRoundId(sessionId));
    }

    private int queuedRowCount(Long sessionId) {
        return jdbcTemplate.queryForObject(
                "SELECT count(*) FROM game_session_song_queue WHERE session_id = ?", Integer.class, sessionId);
    }

    private Integer nextQueuePosition(Long sessionId) {
        return jdbcTemplate.queryForObject(
                "SELECT next_queue_position FROM game_sessions WHERE id = ?", Integer.class, sessionId);
    }

    private void authenticateAs(User user) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(new UserPrincipal(user), null, null));
    }

    private User persistUser(String username) {
        User user = new User();
        user.setUsername(username);
        user.setRole(Role.USER);
        user.setAuthProvider(AuthProvider.LOCAL);
        user.setImageUrl(username + "-avatar.png");
        return userRepository.save(user);
    }

    private List<Song> persistSongs(String label, int songCount) {
        List<Song> songs = new ArrayList<>();
        for (int songIndex = 0; songIndex < songCount; songIndex++) {
            Song song = new Song();
            song.setTitle(label + " Song " + songIndex);
            song.setReleaseYear(SHARED_RELEASE_YEAR);
            song.setYoutubeId(label + "-video-" + songIndex);
            SongArtist artist = new SongArtist();
            artist.setSong(song);
            artist.setName(label + " Artist " + songIndex);
            artist.setRole(ArtistRole.MAIN);
            artist.setDisplayOrder(0);
            song.getArtists().add(artist);
            songs.add(song);
        }
        return songRepository.saveAll(songs);
    }

    private Playlist persistPlaylist(User owner, String name, boolean published, List<Song> songs) {
        return transactionTemplate.execute(status -> {
            Playlist playlist = new Playlist();
            playlist.setName(name);
            playlist.setColor("112233");
            playlist.setInviteCode("invite-" + System.nanoTime());
            playlist.setOwner(owner);
            playlist.setPublic(published);
            playlist.getSongs().addAll(songRepository.findAllById(songs.stream().map(Song::getId).toList()));
            return playlistRepository.save(playlist);
        });
    }
}
