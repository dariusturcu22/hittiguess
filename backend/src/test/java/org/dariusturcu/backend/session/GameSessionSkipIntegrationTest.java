package org.dariusturcu.backend.session;

import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.model.group.CreateGroupRequest;
import org.dariusturcu.backend.model.group.DjMode;
import org.dariusturcu.backend.model.group.GroupDetailDTO;
import org.dariusturcu.backend.model.group.JoinGroupRequest;
import org.dariusturcu.backend.model.group.UpdateGroupSettingsRequest;
import org.dariusturcu.backend.model.playlist.Playlist;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.PlaceCardRequest;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.Round;
import org.dariusturcu.backend.model.session.RoundDTO;
import org.dariusturcu.backend.model.session.RoundStatus;
import org.dariusturcu.backend.model.session.SongSkipReason;
import org.dariusturcu.backend.model.session.TitleArtistGuessRequest;
import org.dariusturcu.backend.model.song.ArtistRole;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.song.SongArtist;
import org.dariusturcu.backend.model.song.SongReport;
import org.dariusturcu.backend.model.user.AuthProvider;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.BetRepository;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.dariusturcu.backend.repository.GuessRepository;
import org.dariusturcu.backend.repository.PlaylistRepository;
import org.dariusturcu.backend.repository.RoundRepository;
import org.dariusturcu.backend.repository.SongReportRepository;
import org.dariusturcu.backend.repository.SongRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.UserPrincipal;
import org.dariusturcu.backend.service.GameSessionService;
import org.dariusturcu.backend.service.GameSessionStore;
import org.dariusturcu.backend.service.GroupService;
import org.dariusturcu.backend.service.SongReportService;
import org.dariusturcu.backend.websocket.SessionBroadcastEvent;
import org.dariusturcu.backend.websocket.SessionEventType;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.function.Function;
import java.util.function.Supplier;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;

/**
 * Covers the DJ song skip against a real Postgres instance. The class is not transactional, so each
 * skip commits or rolls back the way it does in a running game.
 */
@Testcontainers
@SpringBootTest(classes = GameSessionLinkOutIntegrationTest.JpaTestConfig.class)
@RecordApplicationEvents
class GameSessionSkipIntegrationTest {

    private static final int PLAYER_COUNT = 4;
    private static final int SONG_COUNT = 30;
    private static final int FIRST_SONG_YEAR = 1960;
    private static final int WIN_CONDITION_CARD_COUNT = 5;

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
    static void migrate() {
        Flyway.configure()
                .dataSource(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword())
                .load()
                .migrate();
    }

    @Autowired
    private GroupService groupService;
    @Autowired
    private GameSessionService gameSessionService;
    @Autowired
    private SongReportService songReportService;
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
    @Autowired
    private BetRepository betRepository;
    @Autowired
    private GuessRepository guessRepository;
    @Autowired
    private SongReportRepository songReportRepository;
    @Autowired
    private PlatformTransactionManager transactionManager;
    @Autowired
    private ApplicationEvents applicationEvents;
    @MockitoSpyBean
    private GameSessionStore gameSessionStore;

    private record Turn(Long sessionId, Long roundId, Long songId, Long djUserId, Long activeUserId,
                        Long bettorUserId, int turnNumber) {
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void aSkipGivesTheSameTurnANewSongAndReportsTheOldOne() {
        Turn turn = startGame("skip-placing");

        gameSessionService.skipSong(turn.sessionId(), turn.djUserId(), SongSkipReason.BROKEN_LINK);

        Turn replacement = currentTurn(turn.sessionId());
        assertThat(replacement.roundId()).isNotEqualTo(turn.roundId());
        assertThat(replacement.songId()).isNotEqualTo(turn.songId());
        assertThat(replacement.turnNumber()).isEqualTo(turn.turnNumber());
        assertThat(replacement.djUserId()).isEqualTo(turn.djUserId());
        assertThat(replacement.activeUserId()).isEqualTo(turn.activeUserId());
        assertThat(inTransaction(() -> gameSessionRepository.findById(turn.sessionId()).orElseThrow().getSkipsRemaining()))
                .isEqualTo(GameSession.MAX_SKIPS_PER_GAME - 1);
        assertThat(reportsFor(turn.songId(), report -> report.getMessage()))
                .containsExactly("The DJ skipped this song during a game. Reason: Broken link");
        assertThat(inTransaction(() -> songReportService.reviewQueue()))
                .filteredOn(item -> item.songId().equals(turn.songId()))
                .flatExtracting(item -> item.openReports())
                .extracting("reason")
                .containsExactly(SongSkipReason.BROKEN_LINK);

        SessionBroadcastEvent skipped = applicationEvents.stream(SessionBroadcastEvent.class)
                .filter(event -> event.type() == SessionEventType.SONG_SKIPPED)
                .findFirst()
                .orElseThrow();
        RoundDTO announced = (RoundDTO) skipped.payload();
        assertThat(announced.id()).isEqualTo(replacement.roundId());
        assertThat(announced.revealedTitle()).isNull();
        assertThat(announced.revealedArtist()).isNull();
        assertThat(announced.revealedYear()).isNull();
    }

    @Test
    void aSkipDuringBettingReturnsTokensAndClearsGuesses() {
        Turn turn = startGame("skip-betting");
        gameSessionService.submitTitleArtistGuess(turn.sessionId(), turn.bettorUserId(),
                new TitleArtistGuessRequest("", titleOf(turn.songId())));
        gameSessionService.lockInPlacement(turn.sessionId(), turn.activeUserId(), new PlaceCardRequest(0));
        gameSessionService.startBettingWindowEffect(turn.roundId());
        gameSessionService.placeBet(turn.sessionId(), turn.bettorUserId(), 1);
        long betsBefore = betRepository.count();
        long guessesBefore = guessRepository.count();
        assertThat(playerValue(turn, Player::getTotalTitlesGuessed)).isEqualTo(1);
        int tokensAfterBet = playerValue(turn, Player::getTokenCount);

        gameSessionService.skipSong(turn.sessionId(), turn.djUserId(), SongSkipReason.SONG_WAS_LEAKED);

        assertThat(playerValue(turn, Player::getTokenCount)).isEqualTo(tokensAfterBet + 1);
        assertThat(playerValue(turn, Player::getTotalTitlesGuessed)).isZero();
        assertThat(betRepository.count()).isEqualTo(betsBefore - 1);
        assertThat(guessRepository.count()).isEqualTo(guessesBefore - 1);
        assertThat(inTransaction(() -> roundRepository.findById(currentTurn(turn.sessionId()).roundId())
                .orElseThrow().getStatus())).isEqualTo(RoundStatus.AWAITING_PLACEMENT);
    }

    @Test
    void onlyThreeSkipsAreAllowedAndASkippedSongNeverReturns() {
        Turn turn = startGame("skip-cap");
        List<Long> playedSongIds = new ArrayList<>(List.of(turn.songId()));
        for (int skip = 0; skip < GameSession.MAX_SKIPS_PER_GAME; skip++) {
            gameSessionService.skipSong(turn.sessionId(), turn.djUserId(), SongSkipReason.NOT_SUITABLE);
            playedSongIds.add(currentTurn(turn.sessionId()).songId());
        }

        assertThatThrownBy(() -> gameSessionService.skipSong(turn.sessionId(), turn.djUserId(), SongSkipReason.NOT_SUITABLE))
                .isInstanceOf(ConflictException.class)
                .hasMessage("No skips left in this game");
        assertThat(playedSongIds).doesNotHaveDuplicates();
    }

    @Test
    void aSkipWithNoUnusedSongEndsTheGameAndKeepsTheReport() {
        Turn turn = startGame("skip-last-song");
        inTransaction(() -> {
            GameSession session = gameSessionRepository.findById(turn.sessionId()).orElseThrow();
            session.setNextQueuePosition(session.getSongQueue().size());
            return session.getId();
        });

        gameSessionService.skipSong(turn.sessionId(), turn.djUserId(), SongSkipReason.BROKEN_LINK);

        assertThat(gameSessionRepository.findById(turn.sessionId())).isEmpty();
        assertThat(reportsFor(turn.songId(), report -> report.getReason())).containsExactly(SongSkipReason.BROKEN_LINK);
    }

    @Test
    void aFailedSkipLeavesNoReportAndNoChange() {
        Turn turn = startGame("skip-rollback");
        Mockito.doThrow(new IllegalStateException("broadcast failed"))
                .when(gameSessionStore).publishRoundEvent(eq(SessionEventType.SONG_SKIPPED), any(), any(Round.class));

        assertThatThrownBy(() -> gameSessionService.skipSong(turn.sessionId(), turn.djUserId(), SongSkipReason.BROKEN_LINK))
                .isInstanceOf(IllegalStateException.class);

        assertThat(currentTurn(turn.sessionId())).isEqualTo(turn);
        assertThat(reportsFor(turn.songId(), report -> report.getReason())).isEmpty();
        assertThat(inTransaction(() -> gameSessionRepository.findById(turn.sessionId()).orElseThrow().getSkipsUsed()))
                .isZero();
    }

    private <Value> Value inTransaction(Supplier<Value> work) {
        return new TransactionTemplate(transactionManager).execute(status -> work.get());
    }

    private <Value> List<Value> reportsFor(Long songId, Function<SongReport, Value> value) {
        return inTransaction(() -> songReportRepository.findAll().stream()
                .filter(report -> report.getSong().getId().equals(songId))
                .map(value)
                .toList());
    }

    private String titleOf(Long songId) {
        return songRepository.findById(songId).orElseThrow().getTitle();
    }

    private int playerValue(Turn turn, Function<Player, Integer> value) {
        return inTransaction(() -> value.apply(gameSessionRepository.findById(turn.sessionId()).orElseThrow()
                .getPlayers().stream()
                .filter(player -> player.getUser().getId().equals(turn.bettorUserId()))
                .findFirst()
                .orElseThrow()));
    }

    private Turn currentTurn(Long sessionId) {
        return inTransaction(() -> {
            GameSession session = gameSessionRepository.findById(sessionId).orElseThrow();
            Round round = roundRepository.findTopBySessionOrderByRoundNumberDesc(session).orElseThrow();
            Player bettor = session.getPlayers().stream()
                    .filter(player -> !player.getId().equals(round.getDjPlayer().getId()))
                    .filter(player -> !player.getId().equals(round.getActivePlayer().getId()))
                    .findFirst()
                    .orElseThrow();
            return new Turn(sessionId, round.getId(), round.getSong().getId(), round.getDjPlayer().getUser().getId(),
                    round.getActivePlayer().getUser().getId(), bettor.getUser().getId(), round.getRoundNumber());
        });
    }

    private Turn startGame(String label) {
        List<User> users = new ArrayList<>();
        for (int playerIndex = 0; playerIndex < PLAYER_COUNT; playerIndex++) {
            users.add(persistUser(label + "-" + playerIndex + "-" + System.nanoTime()));
        }
        User admin = users.getFirst();
        authenticateAs(admin);
        GroupDetailDTO createdGroup = groupService.createGroup(new CreateGroupRequest(null, null));
        for (User joiner : users.subList(1, users.size())) {
            authenticateAs(joiner);
            groupService.joinGroup(new JoinGroupRequest(createdGroup.inviteCode(), null, null, null));
        }

        Long playlistId = inTransaction(() -> {
            Playlist playlist = new Playlist();
            playlist.setName(label);
            playlist.setColor("445566");
            playlist.setInviteCode(label + "-playlist-" + System.nanoTime());
            playlist.setOwner(userRepository.findById(admin.getId()).orElseThrow());
            Playlist savedPlaylist = playlistRepository.save(playlist);
            for (int songIndex = 0; songIndex < SONG_COUNT; songIndex++) {
                persistSong(savedPlaylist, savedPlaylist.getOwner(), label, songIndex);
            }
            return savedPlaylist.getId();
        });

        authenticateAs(admin);
        inTransaction(() -> groupService.updateGroupSettings(createdGroup.id(), new UpdateGroupSettingsRequest(
                Set.of(playlistId), DjMode.ROTATING, WIN_CONDITION_CARD_COUNT, null)));
        inTransaction(() -> groupService.startGameSession(createdGroup.id()));
        return currentTurn(inTransaction(() -> gameSessionRepository.findByGroupId(createdGroup.id()).orElseThrow().getId()));
    }

    private User persistUser(String username) {
        User user = new User();
        user.setUsername(username);
        user.setRole(Role.USER);
        user.setAuthProvider(AuthProvider.LOCAL);
        user.setImageUrl(username + "-avatar.png");
        return userRepository.save(user);
    }

    private void persistSong(Playlist playlist, User addedBy, String label, int songIndex) {
        Song song = new Song();
        song.setTitle(label + " Song " + songIndex);
        song.setReleaseYear(FIRST_SONG_YEAR + songIndex);
        song.setYoutubeId("dQw4w9WgXcQ");
        playlist.addSong(song);
        song.setAddedBy(addedBy);
        Song savedSong = songRepository.save(song);

        SongArtist artist = new SongArtist();
        artist.setSong(savedSong);
        artist.setName(label + " Artist " + songIndex);
        artist.setRole(ArtistRole.MAIN);
        artist.setDisplayOrder(0);
        savedSong.getArtists().add(artist);
        songRepository.save(savedSong);
    }

    private void authenticateAs(User user) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(new UserPrincipal(user), null, null));
    }
}
