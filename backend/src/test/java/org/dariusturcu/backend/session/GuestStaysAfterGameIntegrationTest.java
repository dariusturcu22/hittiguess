package org.dariusturcu.backend.session;

import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.history.GameHistoryService;
import org.dariusturcu.backend.history.GameParticipantSummary;
import org.dariusturcu.backend.history.GameSummary;
import org.dariusturcu.backend.model.group.CreateGroupRequest;
import org.dariusturcu.backend.model.group.DjMode;
import org.dariusturcu.backend.model.group.GroupDetailDTO;
import org.dariusturcu.backend.model.group.GroupStatus;
import org.dariusturcu.backend.model.group.Guest;
import org.dariusturcu.backend.model.user.ReadyMadePictures;
import org.dariusturcu.backend.model.group.Member;
import org.dariusturcu.backend.model.group.PlayMode;
import org.dariusturcu.backend.model.group.UpdateGroupSettingsRequest;
import org.dariusturcu.backend.model.playlist.Playlist;
import org.dariusturcu.backend.model.session.PlaceCardRequest;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.Round;
import org.dariusturcu.backend.model.session.RoundTiming;
import org.dariusturcu.backend.model.song.ArtistRole;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.song.SongArtist;
import org.dariusturcu.backend.model.user.AuthProvider;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.dariusturcu.backend.repository.GroupRepository;
import org.dariusturcu.backend.repository.GuestRepository;
import org.dariusturcu.backend.repository.PlaylistRepository;
import org.dariusturcu.backend.repository.RoundRepository;
import org.dariusturcu.backend.repository.SongRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.scheduling.DeadlineDispatcher;
import org.dariusturcu.backend.scheduling.GameDeadlineReader;
import org.dariusturcu.backend.security.UserPrincipal;
import org.dariusturcu.backend.security.util.TokenHasher;
import org.dariusturcu.backend.service.GameSessionService;
import org.dariusturcu.backend.service.GroupService;
import org.dariusturcu.backend.service.GuestService;
import org.dariusturcu.backend.service.MemberRemovalListener;
import org.dariusturcu.backend.service.SessionLifecycleService;
import org.dariusturcu.backend.service.SessionPresenceService;
import org.dariusturcu.backend.service.SessionResultsStore;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.CompletableFuture;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Plays whole games with guests against Postgres. Each step commits, so the listeners that run
 * after a commit take part as they do in production.
 */
@Testcontainers
@SpringBootTest(classes = GameSessionLifecycleIntegrationTest.JpaTestConfig.class)
@Import(MemberRemovalListener.class)
class GuestStaysAfterGameIntegrationTest {

    private static final String GUEST_NAME = "Sam";
    private static final String GUEST_PICTURE = "owl";
    private static final String OTHER_GUEST_NAME = "Kim";
    private static final String OTHER_GUEST_PICTURE = "fox";
    private static final int GAMES_IN_A_ROW = 3;
    private static final int CARDS_TO_WIN = 5;
    private static final int SONG_COUNT = 45;
    private static final int FIRST_RELEASE_YEAR = 1950;
    private static final int MAX_ROUNDS = 40;
    private static final int MAX_DISPATCH_PASSES = 20;
    private static final Duration ROUND_STEPS_HORIZON = RoundTiming.LOCK_IN_COUNTDOWN
            .plus(RoundTiming.BETTING_WINDOW).plus(RoundTiming.REVEAL_HOLD);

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
    private DeadlineDispatcher deadlineDispatcher;
    @Autowired
    private GameDeadlineReader gameDeadlineReader;
    @Autowired
    private GroupService groupService;
    @Autowired
    private GuestService guestService;
    @Autowired
    private GameSessionService gameSessionService;
    @Autowired
    private SessionLifecycleService sessionLifecycleService;
    @Autowired
    private SessionPresenceService sessionPresenceService;
    @Autowired
    private SessionResultsStore resultsStore;
    @Autowired
    private GameHistoryService history;
    @Autowired
    private GroupRepository groupRepository;
    @Autowired
    private GuestRepository guestRepository;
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
    private TransactionTemplate transaction;

    private User host;
    private Long groupId;
    private String joinCode;

    private record JoinedGuest(User user, String restoreToken) {
    }

    @BeforeEach
    void openALobby() {
        host = userRepository.save(newAccount("guest-stays-host-" + System.nanoTime()));
        Long playlistId = transaction.execute(status -> persistPlaylist().getId());
        authenticateAs(host);
        GroupDetailDTO group = groupService.createGroup(new CreateGroupRequest(null, null));
        groupId = group.id();
        joinCode = group.joinCode();
        groupService.updateGroupSettings(groupId, new UpdateGroupSettingsRequest(
                Set.of(playlistId), DjMode.ROTATING, CARDS_TO_WIN, null, null, PlayMode.ROOM));
    }

    @AfterEach
    void signOut() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void guestsWithOneNameCanJoinTwoLobbiesAtTheSameTime() throws Exception {
        String sharedName = "Same " + System.nanoTime() % 1_000_000;
        String firstJoinCode = joinCode;
        openALobby();
        String secondJoinCode = joinCode;

        CompletableFuture<GuestService.GuestSession> secondJoin = transaction.execute(status -> {
            guestService.join(firstJoinCode, sharedName, GUEST_PICTURE, null);
            CompletableFuture<GuestService.GuestSession> waitingJoin = CompletableFuture.supplyAsync(
                    () -> guestService.join(secondJoinCode, sharedName, GUEST_PICTURE, null));
            assertThatThrownBy(() -> waitingJoin.get(1, TimeUnit.SECONDS)).isInstanceOf(TimeoutException.class);
            return waitingJoin;
        });

        assertThat(secondJoin.get(10, TimeUnit.SECONDS).groupId()).isEqualTo(groupId);
    }

    @Test
    void theSameGuestPlaysThreeGamesInARow() {
        JoinedGuest guest = joinAsGuest(GUEST_NAME, GUEST_PICTURE);

        for (int game = 1; game <= GAMES_IN_A_ROW; game++) {
            Long sessionId = startGame();
            assertThat(playerUserIds(sessionId)).containsExactlyInAnyOrder(host.getId(), guest.user().getId());

            playToTheEnd(sessionId);

            assertThat(lobbyStatus()).isEqualTo(GroupStatus.OPEN);
            assertGuestHoldsTheSeat(guest, GUEST_NAME, GUEST_PICTURE);
            assertThat(history.export(host.getId())).hasSize(game);
        }
    }

    @Test
    void aReloadOnTheResultsPageRestoresTheGuestAndItsResults() {
        JoinedGuest guest = joinAsGuest(GUEST_NAME, GUEST_PICTURE);
        playToTheEnd(startGame());

        assertThat(guestService.restore(guest.restoreToken()).groupId()).isEqualTo(groupId);
        assertThat(resultsStore.get(groupId).orElseThrow().wasPlayedBy(guest.user().getId())).isTrue();
        assertThat(guestService.join(joinCode, GUEST_NAME, GUEST_PICTURE, guest.restoreToken()).restoreToken())
                .isEqualTo(guest.restoreToken());
        assertThat(memberUserIds()).containsExactlyInAnyOrder(host.getId(), guest.user().getId());
    }

    @Test
    void aGameThatEndsEarlyKeepsTheGuestForTheNextOne() {
        JoinedGuest guest = joinAsGuest(GUEST_NAME, GUEST_PICTURE);

        sessionLifecycleService.abandonSession(startGame());

        assertThat(lobbyStatus()).isEqualTo(GroupStatus.OPEN);
        assertGuestHoldsTheSeat(guest, GUEST_NAME, GUEST_PICTURE);
        assertThat(playerUserIds(startGame())).contains(guest.user().getId());
        abandonRunningGame();
    }

    @Test
    void aGuestWhoLeavesAfterTheGameIsDeletedAtOnce() {
        JoinedGuest guest = joinAsGuest(GUEST_NAME, GUEST_PICTURE);
        playToTheEnd(startGame());

        authenticateAs(guest.user());
        groupService.leaveGroup(groupId);

        assertGuestIsDeleted(guest);
        assertThat(memberUserIds()).containsExactly(host.getId());
    }

    @Test
    void aGuestWhoLeavesDuringAGameIsDeletedWhenItEndsAndTheOtherGuestStays() {
        JoinedGuest leavingGuest = joinAsGuest(GUEST_NAME, GUEST_PICTURE);
        JoinedGuest stayingGuest = joinAsGuest(OTHER_GUEST_NAME, OTHER_GUEST_PICTURE);
        Long sessionId = startGame();

        sessionPresenceService.leaveGame(sessionId, leavingGuest.user().getId());
        abandonRunningGame();

        assertGuestIsDeleted(leavingGuest);
        assertGuestHoldsTheSeat(stayingGuest, OTHER_GUEST_NAME, OTHER_GUEST_PICTURE);
    }

    @Test
    void aGuestWhoseLeavingEndsTheGameIsDeleted() {
        JoinedGuest guest = joinAsGuest(GUEST_NAME, GUEST_PICTURE);
        Long sessionId = startGame();

        sessionPresenceService.leaveGame(sessionId, guest.user().getId());
        assertThatThrownBy(() -> guestService.restore(guest.restoreToken()))
                .isInstanceOf(ResourceNotFoundException.class);
        dispatchStoredDeadlines();
        abandonRunningGame();

        assertGuestIsDeleted(guest);
        assertThat(memberUserIds()).containsExactly(host.getId());
    }

    @Test
    void aGuestRemovedByTheHostAfterTheGameIsDeletedAtOnce() {
        JoinedGuest guest = joinAsGuest(GUEST_NAME, GUEST_PICTURE);
        playToTheEnd(startGame());

        removeAsHost(guest);

        assertGuestIsDeleted(guest);
    }

    @Test
    void aGuestRemovedByTheHostDuringAGameLosesAccessAndIsDeletedWhenItEnds() {
        JoinedGuest removedGuest = joinAsGuest(GUEST_NAME, GUEST_PICTURE);
        JoinedGuest stayingGuest = joinAsGuest(OTHER_GUEST_NAME, OTHER_GUEST_PICTURE);
        startGame();

        removeAsHost(removedGuest);
        assertThatThrownBy(() -> guestService.restore(removedGuest.restoreToken()))
                .isInstanceOf(ResourceNotFoundException.class);
        abandonRunningGame();

        assertGuestIsDeleted(removedGuest);
        assertGuestHoldsTheSeat(stayingGuest, OTHER_GUEST_NAME, OTHER_GUEST_PICTURE);
    }

    @Test
    void theLobbyAndItsGuestAreDeletedWhenTheHostAndThenTheGuestLeave() {
        JoinedGuest guest = joinAsGuest(GUEST_NAME, GUEST_PICTURE);
        playToTheEnd(startGame());

        authenticateAs(host);
        groupService.leaveGroup(groupId);
        assertGuestHoldsTheSeat(guest, GUEST_NAME, GUEST_PICTURE);
        authenticateAs(guest.user());
        groupService.leaveGroup(groupId);

        assertGuestIsDeleted(guest);
        assertThat(groupRepository.existsById(groupId)).isFalse();
    }

    @Test
    void anAbandonedLobbyDeletesItsGuestAndKeepsTheHostsHistory() {
        JoinedGuest guest = joinAsGuest(GUEST_NAME, GUEST_PICTURE);
        playToTheEnd(startGame());
        List<GameSummary> historyBeforeExpiry = history.export(host.getId());
        assertThat(historyBeforeExpiry).singleElement().satisfies(game -> {
            assertThat(game.participants()).extracting(GameParticipantSummary::displayName).contains(GUEST_NAME);
            assertThat(game.participants()).extracting(GameParticipantSummary::userId)
                    .containsExactlyInAnyOrder(host.getId(), null);
        });

        transaction.executeWithoutResult(status -> groupRepository.findById(groupId).orElseThrow()
                .setExpiresAt(Instant.now().minusSeconds(1)));
        groupService.deleteExpiredGroups();

        assertGuestIsDeleted(guest);
        assertThat(groupRepository.existsById(groupId)).isFalse();
        assertThat(history.export(host.getId())).isEqualTo(historyBeforeExpiry);
    }

    private JoinedGuest joinAsGuest(String name, String pictureId) {
        String restoreToken = guestService.join(joinCode, name, pictureId, null).restoreToken();
        Guest guest = guestRepository.findByTokenHash(TokenHasher.hash(restoreToken)).orElseThrow();
        return new JoinedGuest(guest.getUser(), restoreToken);
    }

    private Long startGame() {
        authenticateAs(host);
        groupService.startGameSession(groupId);
        return gameSessionRepository.findByGroupId(groupId).orElseThrow().getId();
    }

    private void playToTheEnd(Long sessionId) {
        for (int round = 0; round < MAX_ROUNDS && gameSessionRepository.existsById(sessionId); round++) {
            transaction.executeWithoutResult(status -> placeCorrectly(sessionId));
            dispatchStoredDeadlines();
        }
        assertThat(gameSessionRepository.existsById(sessionId)).isFalse();
    }

    private void placeCorrectly(Long sessionId) {
        Round round = roundRepository.findTopBySessionOrderByRoundNumberDesc(
                gameSessionRepository.findById(sessionId).orElseThrow()).orElseThrow();
        Player activePlayer = round.getActivePlayer();
        int releaseYear = round.getSong().getReleaseYear();
        int correctPosition = (int) activePlayer.getTimeline().stream()
                .filter(card -> card.getReleaseYear() < releaseYear)
                .count();
        gameSessionService.lockInPlacement(sessionId, activePlayer.getUser().getId(), new PlaceCardRequest(correctPosition));
    }

    private void abandonRunningGame() {
        gameSessionRepository.findByGroupId(groupId)
                .ifPresent(session -> sessionLifecycleService.abandonSession(session.getId()));
    }

    private void dispatchStoredDeadlines() {
        Instant dispatchTime = Instant.now().plus(ROUND_STEPS_HORIZON);
        for (int pass = 0; pass < MAX_DISPATCH_PASSES
                && gameDeadlineReader.pendingTransitions().stream().anyMatch(transition -> transition.isDue(dispatchTime));
                pass++) {
            deadlineDispatcher.dispatchDueTransitions(dispatchTime);
        }
    }

    private void removeAsHost(JoinedGuest guest) {
        Long memberId = transaction.execute(status -> seatOf(guest).getId());
        authenticateAs(host);
        groupService.removeMember(groupId, memberId);
    }

    private Member seatOf(JoinedGuest guest) {
        return groupRepository.findById(groupId).orElseThrow().getMembers().stream()
                .filter(member -> member.getUser().getId().equals(guest.user().getId()))
                .findFirst()
                .orElseThrow();
    }

    private void assertGuestHoldsTheSeat(JoinedGuest guest, String name, String pictureId) {
        transaction.executeWithoutResult(status -> {
            Member seat = seatOf(guest);
            assertThat(seat.getDisplayName()).isEqualTo(name);
            assertThat(seat.getAvatarUrl()).isEqualTo(ReadyMadePictures.avatarOf(pictureId));
        });
        assertThat(guestService.restore(guest.restoreToken()).groupId()).isEqualTo(groupId);
    }

    private void assertGuestIsDeleted(JoinedGuest guest) {
        assertThat(userRepository.existsById(guest.user().getId())).isFalse();
        assertThat(guestRepository.findByTokenHash(TokenHasher.hash(guest.restoreToken()))).isEmpty();
        assertThatThrownBy(() -> guestService.restore(guest.restoreToken()))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    private GroupStatus lobbyStatus() {
        return groupRepository.findById(groupId).orElseThrow().getStatus();
    }

    private List<Long> memberUserIds() {
        return transaction.execute(status -> groupRepository.findById(groupId).orElseThrow().getMembers().stream()
                .map(member -> member.getUser().getId())
                .toList());
    }

    private List<Long> playerUserIds(Long sessionId) {
        return transaction.execute(status -> gameSessionRepository.findById(sessionId).orElseThrow().getPlayers().stream()
                .map(player -> player.getUser().getId())
                .toList());
    }

    private void authenticateAs(User user) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(new UserPrincipal(user), null, null));
    }

    private User newAccount(String username) {
        User user = new User();
        user.setUsername(username);
        user.setRole(Role.USER);
        user.setAuthProvider(AuthProvider.LOCAL);
        return user;
    }

    private Playlist persistPlaylist() {
        Playlist playlist = new Playlist();
        playlist.setName("Guest games");
        playlist.setColor("112233");
        playlist.setInviteCode("guest-games-" + System.nanoTime());
        playlist.setOwner(host);
        Playlist savedPlaylist = playlistRepository.save(playlist);
        for (int songIndex = 0; songIndex < SONG_COUNT; songIndex++) {
            persistSong(savedPlaylist, FIRST_RELEASE_YEAR + songIndex);
        }
        return savedPlaylist;
    }

    private void persistSong(Playlist playlist, int releaseYear) {
        Song song = new Song();
        song.setTitle("Song " + releaseYear);
        song.setReleaseYear(releaseYear);
        song.setYoutubeId("guest-games-" + System.nanoTime());
        song.setAddedBy(host);
        playlist.addSong(song);
        SongArtist artist = new SongArtist();
        artist.setSong(song);
        artist.setName("Artist " + releaseYear);
        artist.setRole(ArtistRole.MAIN);
        artist.setDisplayOrder(0);
        song.getArtists().add(artist);
        songRepository.save(song);
    }
}
