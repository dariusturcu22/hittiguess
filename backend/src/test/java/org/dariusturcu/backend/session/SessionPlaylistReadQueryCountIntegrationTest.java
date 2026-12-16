package org.dariusturcu.backend.session;

import org.dariusturcu.backend.model.group.DjMode;
import org.dariusturcu.backend.model.group.Group;
import org.dariusturcu.backend.model.group.GroupStatus;
import org.dariusturcu.backend.model.mapper.PlaylistMapper;
import org.dariusturcu.backend.model.mapper.SessionMapper;
import org.dariusturcu.backend.model.mapper.SongMapper;
import org.dariusturcu.backend.model.playlist.Playlist;
import org.dariusturcu.backend.model.playlist.PlaylistDetailDTO;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.GameSessionDTO;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.PlayerCard;
import org.dariusturcu.backend.model.session.PlayerStatus;
import org.dariusturcu.backend.model.session.Round;
import org.dariusturcu.backend.model.session.RoundStatus;
import org.dariusturcu.backend.model.session.SessionStatus;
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
import org.dariusturcu.backend.repository.PlaylistRepository;
import org.dariusturcu.backend.repository.RoundRepository;
import org.dariusturcu.backend.repository.SongRepository;
import org.dariusturcu.backend.repository.UserRepository;

import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import org.flywaydb.core.Flyway;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.persistence.autoconfigure.EntityScan;
import org.springframework.boot.security.oauth2.client.autoconfigure.OAuth2ClientAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Pins the number of SQL statements behind a late game session read and a large playlist read.
 * Both reads must stay near-constant in the number of songs: artists and songs load in batches
 * instead of one statement for each song.
 */
@Testcontainers
@SpringBootTest(classes = SessionPlaylistReadQueryCountIntegrationTest.JpaTestConfig.class)
@Transactional
class SessionPlaylistReadQueryCountIntegrationTest {

    private static final int PLAYER_COUNT = 5;
    private static final int CARDS_PER_PLAYER = 15;
    private static final int PLAYLIST_SONG_COUNT = 500;
    private static final int ARTISTS_PER_SONG = 2;
    private static final int BASE_RELEASE_YEAR = 1950;
    private static final int RELEASE_YEAR_SPAN = 70;
    private static final int WIN_CONDITION_CARD_COUNT = 20;
    private static final int JOIN_CODE_LENGTH = 4;
    private static final String SONG_ARTISTS_SONG_ID_INDEX = "song_artists_song_id_idx";
    private static final String SONG_PLAYLISTS_PLAYLIST_ID_INDEX = "song_playlists_playlist_id_idx";
    private static final String PLAYER_CARDS_PLAYER_ID_INDEX = "player_cards_player_id_idx";
    private static final String ROUNDS_SESSION_ID_INDEX = "rounds_session_id_idx";
    private static final String PLAYERS_SESSION_ID_INDEX = "players_session_id_idx";
    private static final long SESSION_READ_STATEMENT_LIMIT = 15;
    private static final long PLAYLIST_READ_STATEMENT_LIMIT = 12;

    @Configuration
    @EnableAutoConfiguration(exclude = OAuth2ClientAutoConfiguration.class)
    @EntityScan("org.dariusturcu.backend.model")
    @EnableJpaRepositories(basePackageClasses = GameSessionRepository.class)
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
        SessionMapper sessionMapper(BetRepository betRepository) {
            return new SessionMapper(betRepository);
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
    private JdbcTemplate jdbcTemplate;
    @Autowired
    private EntityManager entityManager;
    @Autowired
    private EntityManagerFactory entityManagerFactory;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private SongRepository songRepository;
    @Autowired
    private PlaylistRepository playlistRepository;
    @Autowired
    private GameSessionRepository gameSessionRepository;
    @Autowired
    private RoundRepository roundRepository;
    @Autowired
    private GroupRepository groupRepository;
    @Autowired
    private SessionMapper sessionMapper;
    @Autowired
    private PlaylistMapper playlistMapper;

    private User persistUser(String username) {
        User user = new User();
        user.setUsername(username);
        user.setRole(Role.USER);
        user.setAuthProvider(AuthProvider.LOCAL);
        user.setImageUrl(username + "-avatar.png");
        return userRepository.save(user);
    }

    private List<Song> persistSongs(String label, User owner, int songCount) {
        List<Song> songs = new ArrayList<>();
        for (int songIndex = 0; songIndex < songCount; songIndex++) {
            Song song = new Song();
            song.setTitle(label + " Song " + songIndex);
            song.setReleaseYear(BASE_RELEASE_YEAR + songIndex % RELEASE_YEAR_SPAN);
            song.setYoutubeId(label + "-video-" + songIndex);
            song.setVerificationStatus(VerificationStatus.VERIFIED);
            song.setAddedBy(owner);
            for (int artistIndex = 0; artistIndex < ARTISTS_PER_SONG; artistIndex++) {
                SongArtist artist = new SongArtist();
                artist.setSong(song);
                artist.setName(label + " Artist " + songIndex + "-" + artistIndex);
                artist.setRole(artistIndex == 0 ? ArtistRole.MAIN : ArtistRole.FEATURED);
                artist.setDisplayOrder(artistIndex);
                song.getArtists().add(artist);
            }
            songs.add(song);
        }
        return songRepository.saveAll(songs);
    }

    private Group persistGroup() {
        String uniqueSuffix = String.valueOf(System.nanoTime());
        Group group = new Group();
        group.setInviteCode("query-count-group-" + uniqueSuffix);
        group.setJoinCode(uniqueSuffix.substring(uniqueSuffix.length() - JOIN_CODE_LENGTH));
        group.setStatus(GroupStatus.LOCKED);
        group.setDjMode(DjMode.ROTATING);
        group.setWinConditionCardCount(WIN_CONDITION_CARD_COUNT);
        group.setCreatedAt(Instant.now());
        return groupRepository.save(group);
    }

    private Statistics statistics() {
        return entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
    }

    private void detachEverything() {
        entityManager.flush();
        entityManager.clear();
    }

    @Test
    void lateGameSessionReadStaysWithinTheStatementLimit() {
        User admin = persistUser("query-count-session-admin-" + System.nanoTime());
        List<Song> songs = persistSongs("session-read", admin, PLAYER_COUNT * CARDS_PER_PLAYER + 1);

        GameSession session = new GameSession();
        session.setGroupId(persistGroup().getId());
        session.setStatus(SessionStatus.IN_PROGRESS);
        session.setDjMode(DjMode.ROTATING);
        session.setWinConditionCardCount(WIN_CONDITION_CARD_COUNT);
        session.setCurrentRoundNumber(1);
        session.setCurrentGameRoundNumber(1);
        session.setCreatedAt(Instant.now());
        List<Player> players = new ArrayList<>();
        int songCursor = 0;
        for (int playerIndex = 0; playerIndex < PLAYER_COUNT; playerIndex++) {
            User user = persistUser("query-count-session-player-" + playerIndex + "-" + System.nanoTime());
            Player player = new Player();
            player.setUser(user);
            player.setDisplayName(user.getUsername());
            player.setTurnOrder(playerIndex);
            player.setStatus(PlayerStatus.ACTIVE);
            player.setConnected(true);
            for (int cardIndex = 0; cardIndex < CARDS_PER_PLAYER; cardIndex++) {
                player.addCard(PlayerCard.of(songs.get(songCursor++)));
            }
            session.addPlayer(player);
            players.add(player);
        }
        GameSession savedSession = gameSessionRepository.save(session);

        Round round = new Round();
        round.setSession(savedSession);
        round.setRoundNumber(1);
        round.setGameRoundNumber(1);
        round.setActivePlayer(players.getFirst());
        round.setDjPlayer(players.getLast());
        round.setSong(songs.getLast());
        round.setStatus(RoundStatus.REVEALED);
        roundRepository.save(round);
        detachEverything();
        statistics().clear();

        GameSession loadedSession = gameSessionRepository.findById(savedSession.getId()).orElseThrow();
        Round currentRound = roundRepository.findTopBySessionOrderByRoundNumberDesc(loadedSession).orElseThrow();
        GameSessionDTO snapshot = sessionMapper.toSessionDTO(loadedSession, currentRound);

        long statementCount = statistics().getPrepareStatementCount();
        assertThat(snapshot.players()).hasSize(PLAYER_COUNT);
        assertThat(snapshot.players().getFirst().timeline()).hasSize(CARDS_PER_PLAYER);
        assertThat(snapshot.players().getFirst().timeline().getFirst().artist()).contains(", ");
        assertThat(statementCount).isLessThanOrEqualTo(SESSION_READ_STATEMENT_LIMIT);
    }

    @Test
    void largePlaylistReadStaysWithinTheStatementLimit() {
        User owner = persistUser("query-count-playlist-owner-" + System.nanoTime());
        Playlist playlist = new Playlist();
        playlist.setName("Query count playlist");
        playlist.setColor("778899");
        playlist.setInviteCode("query-count-playlist-" + System.nanoTime());
        playlist.setOwner(owner);
        Playlist savedPlaylist = playlistRepository.save(playlist);
        for (Song song : persistSongs("playlist-read", owner, PLAYLIST_SONG_COUNT)) {
            savedPlaylist.addSong(song);
        }
        playlistRepository.save(savedPlaylist);
        detachEverything();
        statistics().clear();

        Playlist loadedPlaylist = playlistRepository.findById(savedPlaylist.getId()).orElseThrow();
        PlaylistDetailDTO detail = playlistMapper.toDetailDTOForViewer(loadedPlaylist, owner.getId());

        long statementCount = statistics().getPrepareStatementCount();
        assertThat(detail.songs()).hasSize(PLAYLIST_SONG_COUNT);
        assertThat(detail.songs().getFirst().artists()).hasSize(ARTISTS_PER_SONG);
        assertThat(statementCount).isLessThanOrEqualTo(PLAYLIST_READ_STATEMENT_LIMIT);
    }

    @Test
    void lookupIndexesExistOnTheReadPathTables() {
        List<String> indexNames = jdbcTemplate.queryForList(
                "SELECT indexname FROM pg_indexes "
                        + "WHERE tablename IN ('song_artists', 'song_playlists', 'player_cards', 'rounds', 'players')",
                String.class);

        assertThat(indexNames).contains(
                SONG_ARTISTS_SONG_ID_INDEX,
                SONG_PLAYLISTS_PLAYLIST_ID_INDEX,
                PLAYER_CARDS_PLAYER_ID_INDEX,
                ROUNDS_SESSION_ID_INDEX,
                PLAYERS_SESSION_ID_INDEX);
    }
}
