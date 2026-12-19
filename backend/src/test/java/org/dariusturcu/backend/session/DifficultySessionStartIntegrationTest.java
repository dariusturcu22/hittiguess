package org.dariusturcu.backend.session;

import org.dariusturcu.backend.service.AdmissionGuards;
import org.dariusturcu.backend.service.InviteCodeGenerator;
import org.dariusturcu.backend.difficulty.DifficultyBand;
import org.dariusturcu.backend.difficulty.DifficultyTier;
import org.dariusturcu.backend.difficulty.DifficultyTunedSongSelector;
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
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.song.ArtistRole;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.song.SongArtist;
import org.dariusturcu.backend.model.song.VerificationStatus;
import org.dariusturcu.backend.model.user.AuthProvider;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.BetRepository;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.dariusturcu.backend.repository.GroupRepository;
import org.dariusturcu.backend.repository.PlaylistMembershipRepository;
import org.dariusturcu.backend.repository.PlaylistRepository;
import org.dariusturcu.backend.repository.RoundRepository;
import org.dariusturcu.backend.repository.SongRepository;
import org.dariusturcu.backend.repository.StoredSessionResultsRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.UserPrincipal;
import org.dariusturcu.backend.service.GameSessionService;
import org.dariusturcu.backend.service.GroupService;
import org.dariusturcu.backend.service.PlaylistAccessService;
import org.dariusturcu.backend.service.SessionResultsStore;
import tools.jackson.databind.json.JsonMapper;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.persistence.autoconfigure.EntityScan;
import org.springframework.boot.security.oauth2.client.autoconfigure.OAuth2ClientAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.sql.SQLException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Covers prepared-tier session starts end to end against a real Postgres instance: the
 * full hidden pool is selected only when the session starts, and parallel starts on one
 * group create a single session.
 */
@Testcontainers
@SpringBootTest(classes = DifficultySessionStartIntegrationTest.JpaTestConfig.class)
@Transactional
class DifficultySessionStartIntegrationTest {

    private static final int TWO_PLAYER_WIN_CONDITION_CARD_COUNT = 5;
    private static final int PREPARED_POOL_SIZE = 30;
    private static final int PARALLEL_START_COUNT = 2;
    private static final int START_BARRIER_TIMEOUT_SECONDS = 10;
    private static final int START_RESULT_TIMEOUT_SECONDS = 30;

    @Configuration
    @Import(SessionFlowTestConfig.class)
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
        org.dariusturcu.backend.difficulty.PreparedDifficultyService preparedDifficultyService(
                javax.sql.DataSource dataSource, SongRepository songs) {
            return new org.dariusturcu.backend.difficulty.PreparedDifficultyService(
                    new org.springframework.jdbc.core.JdbcTemplate(dataSource),
                    Mockito.mock(org.springframework.jdbc.core.JdbcTemplate.class), songs,
                    new SongDifficultyScorer(), new DifficultyBand());
        }

        @Bean
        DifficultyTunedSongSelector difficultySelector(
                org.dariusturcu.backend.difficulty.PreparedDifficultyService prepared) {
            return new DifficultyTunedSongSelector(prepared);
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
    private GroupService groupService;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private PlaylistRepository playlistRepository;
    @Autowired
    private SongRepository songRepository;
    @Autowired
    private GameSessionRepository gameSessionRepository;
    @Autowired
    private RoundRepository roundRepository;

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

    private Song persistCatalogSong(Playlist playlist, User addedBy, int releaseYear, String title,
                                    VerificationStatus status, Integer sitelinksCount, String youtubeId) {
        Song song = new Song();
        song.setTitle(title);
        song.setReleaseYear(releaseYear);
        song.setYoutubeId(youtubeId);
        song.setVerificationStatus(status);
        song.setWikidataSitelinksCount(sitelinksCount);
        if (playlist != null) {
            playlist.addSong(song);
        }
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

    private GroupDetailDTO twoPlayerGroup(User admin, User other, Playlist playlist, int winConditionCardCount) {
        authenticateAs(admin);
        GroupDetailDTO createdGroup = groupService.createGroup(new CreateGroupRequest(null, null));
        authenticateAs(other);
        groupService.joinGroup(new JoinGroupRequest(createdGroup.inviteCode(), null, null, null));

        authenticateAs(admin);
        groupService.updateGroupSettings(createdGroup.id(), new UpdateGroupSettingsRequest(
                playlist == null ? Set.of() : Set.of(playlist.getId()), DjMode.ROTATING, winConditionCardCount, null));
        return createdGroup;
    }

    private Playlist playlistWithSongs(String label, User owner, int songCount, VerificationStatus status,
                                       Integer sitelinksCount) {
        Playlist playlist = new Playlist();
        playlist.setName(label + " Playlist");
        playlist.setColor("778899");
        playlist.setInviteCode(label + "-playlist-" + System.nanoTime());
        playlist.setOwner(owner);
        Playlist savedPlaylist = playlistRepository.save(playlist);
        for (int songIndex = 0; songIndex < songCount; songIndex++) {
            persistCatalogSong(savedPlaylist, owner, 1950 + songIndex, label + " Song " + songIndex,
                    status, sitelinksCount, label + "-video-" + songIndex);
        }
        return savedPlaylist;
    }

    private Set<Long> playedSongIds(GameSession session) {
        Set<Long> playedIds = new HashSet<>();
        session.getPlayers().forEach(player ->
                player.getTimeline().forEach(card -> playedIds.add(card.getSong().getId())));
        playedIds.addAll(session.getSongQueue());
        roundRepository.findTopBySessionOrderByRoundNumberDesc(session)
                .ifPresent(round -> playedIds.add(round.getSong().getId()));
        return playedIds;
    }

    @Test
    void confirmedTierProducesTheFullHiddenPoolOnlyAtStart() {
        User admin = persistUser("prepared-admin-" + System.nanoTime());
        User other = persistUser("prepared-player-" + System.nanoTime());
        playlistWithSongs("prepared", admin, PREPARED_POOL_SIZE, VerificationStatus.VERIFIED, 40);
        GroupDetailDTO group = twoPlayerGroup(admin, other, null, TWO_PLAYER_WIN_CONDITION_CARD_COUNT);
        groupService.updateGroupSettings(group.id(), new UpdateGroupSettingsRequest(null, null, null, null, DifficultyTier.EASY));
        assertThat(gameSessionRepository.findByGroupId(group.id())).isEmpty();
        songRepository.flush();

        groupService.startGameSession(group.id());

        GameSession session = gameSessionRepository.findByGroupId(group.id()).orElseThrow();
        assertThat(session.getDifficultyTier()).isEqualTo(DifficultyTier.EASY);
        assertThat(playedSongIds(session)).hasSize(PREPARED_POOL_SIZE);
    }

    @Test
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
    void overlappingStartsCreateExactlyOneSession() throws Exception {
        User admin = persistUser("parallel-admin-" + System.nanoTime());
        User other = persistUser("parallel-player-" + System.nanoTime());
        for (int songNumber = 0; songNumber < PREPARED_POOL_SIZE; songNumber++) {
            persistCatalogSong(null, admin, 2000, "Parallel " + songNumber, VerificationStatus.VERIFIED, 40,
                    "parallel-" + System.nanoTime());
        }
        GroupDetailDTO group = twoPlayerGroup(admin, other, null, TWO_PLAYER_WIN_CONDITION_CARD_COUNT);
        groupService.updateGroupSettings(group.id(), new UpdateGroupSettingsRequest(null, null, null, null, DifficultyTier.EASY));
        var ready = new java.util.concurrent.CountDownLatch(PARALLEL_START_COUNT);
        var start = new java.util.concurrent.CountDownLatch(1);
        try (var workers = java.util.concurrent.Executors.newFixedThreadPool(PARALLEL_START_COUNT)) {
            List<java.util.concurrent.Future<Boolean>> outcomes = new ArrayList<>();
            for (int workerNumber = 0; workerNumber < PARALLEL_START_COUNT; workerNumber++) {
                outcomes.add(workers.submit(() -> {
                    authenticateAs(admin);
                    ready.countDown();
                    start.await();
                    try {
                        groupService.startGameSession(group.id());
                        return true;
                    } catch (org.dariusturcu.backend.exception.ConflictException expected) {
                        return false;
                    } finally {
                        SecurityContextHolder.clearContext();
                    }
                }));
            }
            assertThat(ready.await(START_BARRIER_TIMEOUT_SECONDS, java.util.concurrent.TimeUnit.SECONDS)).isTrue();
            start.countDown();
            int successfulStarts = 0;
            for (var outcome : outcomes) {
                if (outcome.get(START_RESULT_TIMEOUT_SECONDS, java.util.concurrent.TimeUnit.SECONDS)) successfulStarts++;
            }
            assertThat(successfulStarts).isEqualTo(1);
            assertThat(gameSessionRepository.findByGroupId(group.id())).isPresent();
        }
    }
}
