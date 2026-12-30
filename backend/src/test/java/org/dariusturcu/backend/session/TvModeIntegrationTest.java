package org.dariusturcu.backend.session;

import org.dariusturcu.backend.controller.GameSessionController;
import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.history.GameHistoryService;
import org.dariusturcu.backend.history.GameParticipantSummary;
import org.dariusturcu.backend.model.group.CreateGroupRequest;
import org.dariusturcu.backend.model.group.DjMode;
import org.dariusturcu.backend.model.group.GroupDetailDTO;
import org.dariusturcu.backend.model.group.Guest;
import org.dariusturcu.backend.model.group.JoinGroupRequest;
import org.dariusturcu.backend.model.group.Member;
import org.dariusturcu.backend.model.group.PlayMode;
import org.dariusturcu.backend.model.group.UpdateGroupSettingsRequest;
import org.dariusturcu.backend.model.mapper.SessionMapper;
import org.dariusturcu.backend.model.playlist.Playlist;
import org.dariusturcu.backend.model.session.PlaceCardRequest;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.PlayerResultDTO;
import org.dariusturcu.backend.model.session.Round;
import org.dariusturcu.backend.model.session.RoundTiming;
import org.dariusturcu.backend.model.session.SongSkipReason;
import org.dariusturcu.backend.model.session.TitleArtistGuessRequest;
import org.dariusturcu.backend.model.song.ArtistRole;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.song.SongArtist;
import org.dariusturcu.backend.model.user.AuthProvider;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.dariusturcu.backend.repository.GroupRepository;
import org.dariusturcu.backend.repository.GuestRepository;
import org.dariusturcu.backend.repository.MemberRepository;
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
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import tools.jackson.databind.json.JsonMapper;

import java.time.Duration;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Plays whole games with a TV in the lobby against Postgres. */
@Testcontainers
@SpringBootTest(classes = GameSessionLifecycleIntegrationTest.JpaTestConfig.class)
@Import(MemberRemovalListener.class)
class TvModeIntegrationTest {

    private static final String GUEST_NAME = "Sam";
    private static final String GUEST_PICTURE = "owl";
    private static final String OTHER_GUEST_NAME = "Kim";
    private static final String OTHER_GUEST_PICTURE = "fox";
    private static final String TV_NAME = "Living room";
    private static final String TV_PICTURE = "panda";
    private static final int PLAYER_COUNT = 3;
    private static final int GAMES_IN_A_ROW = 2;
    private static final int CARDS_TO_WIN = 5;
    private static final int SONG_COUNT = 75;
    private static final int FIRST_RELEASE_YEAR = 1950;
    private static final int MAX_ROUNDS = 60;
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

    @Autowired
    private MemberRepository memberRepository;
    @Autowired
    private SessionMapper sessionMapper;

    private GameSessionController controller;
    private JoinedGuest guest;
    private JoinedGuest otherGuest;
    private JoinedGuest tv;
    private User host;
    private Long groupId;
    private String joinCode;

    private record JoinedGuest(User user, String restoreToken) {
    }

    @BeforeEach
    void openALobby() {
        host = userRepository.save(newAccount("tv-host-" + System.nanoTime()));
        Long playlistId = transaction.execute(status -> persistPlaylist().getId());
        authenticateAs(host);
        GroupDetailDTO group = groupService.createGroup(new CreateGroupRequest(null, null));
        groupId = group.id();
        joinCode = group.joinCode();
        groupService.updateGroupSettings(groupId, new UpdateGroupSettingsRequest(
                Set.of(playlistId), DjMode.ROTATING, CARDS_TO_WIN, null, null, PlayMode.ROOM));
        controller = new GameSessionController(gameSessionService, sessionMapper, resultsStore, groupService,
                org.mockito.Mockito.mock(org.dariusturcu.backend.history.PlayerCountService.class));
        tv = joinAsGuest(TV_NAME, TV_PICTURE);
        guest = joinAsGuest(GUEST_NAME, GUEST_PICTURE);
        otherGuest = joinAsGuest(OTHER_GUEST_NAME, OTHER_GUEST_PICTURE);
        chooseTv(tv.user());
    }

    @AfterEach
    void signOut() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void theTvIsLeftOutOfTurnsResultsAndHistoryInEveryGame() {
        for (int game = 1; game <= GAMES_IN_A_ROW; game++) {
            Long sessionId = startGame();
            assertThat(playerUserIds(sessionId)).containsExactlyInAnyOrder(host.getId(), guest.user().getId(), otherGuest.user().getId());
            Set<Long> turnTakers = new HashSet<>();

            playToTheEnd(sessionId, turnTakers);

            assertThat(turnTakers).isNotEmpty().doesNotContain(tv.user().getId());
            assertThat(resultsStore.get(groupId).orElseThrow().results().cardCountRanking())
                    .extracting(PlayerResultDTO::displayName)
                    .containsExactlyInAnyOrder(host.getUsername(), GUEST_NAME, OTHER_GUEST_NAME);
            assertThat(history.export(host.getId())).hasSize(game).allSatisfy(summary ->
                    assertThat(summary.participants()).extracting(GameParticipantSummary::displayName).doesNotContain(TV_NAME));
            assertThat(lobby().tvMemberId()).isEqualTo(memberIdOf(tv.user()));
        }
    }

    @Test
    void theTvReadsTheGameAndItsResultsWithoutTheHiddenSong() {
        Long sessionId = startGame();
        String title = transaction.execute(status -> currentRound(sessionId).getSong().getTitle());
        String artist = transaction.execute(status -> currentRound(sessionId).getSong().getArtists().getFirst().getName());

        authenticateAs(tv.user());
        String hiddenRound = readSession(sessionId);
        assertThat(hiddenRound).contains(GUEST_NAME).doesNotContain(title).doesNotContain(artist);
        assertThat(memberRepository.existsTvOfSession(sessionId, tv.user().getId())).isTrue();
        assertThat(memberRepository.existsTvOfSession(sessionId, guest.user().getId())).isFalse();

        playToTheEnd(sessionId, new HashSet<>());
        assertThat(controller.getResults(groupId).getBody()).isNotNull();
    }

    @Test
    void theTvCannotPlay() {
        Long sessionId = startGame();
        Long tvUserId = tv.user().getId();

        assertThatThrownBy(() -> gameSessionService.lockInPlacement(sessionId, tvUserId, new PlaceCardRequest(0)))
                .isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> gameSessionService.submitTitleArtistGuess(sessionId, tvUserId, new TitleArtistGuessRequest("Artist", "Song")))
                .isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> gameSessionService.getCurrentRoundLinkOut(sessionId, tvUserId))
                .isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> gameSessionService.skipSong(sessionId, tvUserId, SongSkipReason.BROKEN_LINK))
                .isInstanceOf(AccessDeniedException.class);
        transaction.executeWithoutResult(status -> placeCorrectly(sessionId, new HashSet<>()));
        transaction.executeWithoutResult(status -> gameSessionService.startBettingWindowEffect(currentRound(sessionId).getId()));
        assertThatThrownBy(() -> gameSessionService.placeBet(sessionId, tvUserId, 0))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void theGameGoesOnWhenTheTvDisconnectsOrLeaves() {
        Long sessionId = startGame();

        groupService.disconnectMember(groupId, tv.user().getId());
        assertThat(gameSessionRepository.findById(sessionId).orElseThrow().getZeroConnectedSince()).isNull();
        groupService.reconnectMember(groupId, tv.user().getId());
        sessionPresenceService.leaveGame(sessionId, tv.user().getId());

        assertThat(lobby().tvMemberId()).isNull();
        assertThat(playerUserIds(sessionId)).hasSize(PLAYER_COUNT);
        playToTheEnd(sessionId, new HashSet<>());
        assertGuestIsDeleted(tv);
    }

    @Test
    void theGameGoesOnWhenTheHostRemovesTheTv() {
        Long sessionId = startGame();

        removeAsHost(tv);

        assertThat(lobby().tvMemberId()).isNull();
        authenticateAs(tv.user());
        assertThatThrownBy(() -> readSession(sessionId)).isInstanceOf(AccessDeniedException.class);
        playToTheEnd(sessionId, new HashSet<>());
    }

    @Test
    void anAccountCanBeTheTvAndPlaysTheNextGameWhenTheTvIsTurnedOff() {
        User account = userRepository.save(newAccount("tv-account-" + System.nanoTime()));
        authenticateAs(account);
        groupService.joinGroup(new JoinGroupRequest(null, joinCode, null, null));
        chooseTv(account);
        Long firstSessionId = startGame();
        assertThat(playerUserIds(firstSessionId)).contains(tv.user().getId()).doesNotContain(account.getId());
        abandonRunningGame();

        authenticateAs(host);
        groupService.updateGroupSettings(groupId, tvSettings(false, null));

        assertThat(playerUserIds(startGame())).contains(tv.user().getId(), account.getId());
        abandonRunningGame();
    }

    @Test
    void theTvDoesNotCountTowardsTheMinimumNumberOfPlayers() {
        removeAsHost(guest);
        removeAsHost(otherGuest);

        authenticateAs(host);
        assertThatThrownBy(() -> groupService.startGameSession(groupId)).isInstanceOf(ConflictException.class);
    }

    @Test
    void theHostRoleNeverGoesToTheTvWhileAPlayerIsLeft() {
        authenticateAs(host);
        assertThatThrownBy(() -> groupService.promoteMember(groupId, memberIdOf(tv.user())))
                .isInstanceOf(ConflictException.class);

        groupService.leaveGroup(groupId);

        assertThat(hostMember().getUser().getId()).isEqualTo(guest.user().getId());
        assertThat(lobbyAs(guest.user()).tvMemberId()).isNotNull();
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

    private void playToTheEnd(Long sessionId, Set<Long> turnTakers) {
        for (int round = 0; round < MAX_ROUNDS && gameSessionRepository.existsById(sessionId); round++) {
            transaction.executeWithoutResult(status -> placeCorrectly(sessionId, turnTakers));
            dispatchStoredDeadlines();
        }
        assertThat(gameSessionRepository.existsById(sessionId)).isFalse();
    }

    private Round currentRound(Long sessionId) {
        return roundRepository.findTopBySessionOrderByRoundNumberDesc(
                gameSessionRepository.findById(sessionId).orElseThrow()).orElseThrow();
    }

    private String readSession(Long sessionId) {
        return transaction.execute(status -> JsonMapper.builder().build()
                .writeValueAsString(controller.getSession(sessionId).getBody()));
    }

    private UpdateGroupSettingsRequest tvSettings(boolean isEnabled, Long tvMemberId) {
        return new UpdateGroupSettingsRequest(null, null, null, null, null, null, isEnabled, tvMemberId);
    }

    private void chooseTv(User user) {
        authenticateAs(host);
        groupService.updateGroupSettings(groupId, tvSettings(true, memberIdOf(user)));
    }

    private Long memberIdOf(User user) {
        return transaction.execute(status -> groupRepository.findById(groupId).orElseThrow().getMembers().stream()
                .filter(member -> member.getUser().getId().equals(user.getId()))
                .findFirst()
                .orElseThrow()
                .getId());
    }

    private Member hostMember() {
        return transaction.execute(status -> groupRepository.findById(groupId).orElseThrow().getAdmin().orElseThrow());
    }

    private GroupDetailDTO lobby() {
        return lobbyAs(host);
    }

    private GroupDetailDTO lobbyAs(User viewer) {
        authenticateAs(viewer);
        return groupService.getGroup(groupId);
    }

    private void placeCorrectly(Long sessionId, Set<Long> turnTakers) {
        Round round = currentRound(sessionId);
        Player activePlayer = round.getActivePlayer();
        turnTakers.add(activePlayer.getUser().getId());
        turnTakers.add(round.getDjPlayer().getUser().getId());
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

    private void assertGuestIsDeleted(JoinedGuest guest) {
        assertThat(userRepository.existsById(guest.user().getId())).isFalse();
        assertThat(guestRepository.findByTokenHash(TokenHasher.hash(guest.restoreToken()))).isEmpty();
        assertThatThrownBy(() -> guestService.restore(guest.restoreToken()))
                .isInstanceOf(ResourceNotFoundException.class);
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
        playlist.setName("TV games");
        playlist.setColor("112233");
        playlist.setInviteCode("tv-games-" + System.nanoTime());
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
        song.setYoutubeId("tv-games-" + System.nanoTime());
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
