package org.dariusturcu.backend.session;

import org.dariusturcu.backend.service.AdmissionGuards;
import org.dariusturcu.backend.service.InviteCodeGenerator;
import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.model.group.CreateGroupRequest;
import org.dariusturcu.backend.model.group.DjMode;
import org.dariusturcu.backend.model.group.Group;
import org.dariusturcu.backend.model.group.GroupDetailDTO;
import org.dariusturcu.backend.model.group.GroupInvitePreviewDTO;
import org.dariusturcu.backend.model.group.JoinGroupRequest;
import org.dariusturcu.backend.model.group.UpdateGroupSettingsRequest;
import org.dariusturcu.backend.model.mapper.GroupMapper;
import org.dariusturcu.backend.model.mapper.PlaylistMapper;
import org.dariusturcu.backend.model.mapper.SessionMapper;
import org.dariusturcu.backend.model.mapper.SongMapper;
import org.dariusturcu.backend.model.playlist.Playlist;
import org.dariusturcu.backend.model.session.Bet;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.PlaceCardRequest;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.Round;
import org.dariusturcu.backend.model.session.RoundStatus;
import org.dariusturcu.backend.model.song.ArtistRole;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.song.SongArtist;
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
import org.dariusturcu.backend.repository.SongRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.UserPrincipal;
import org.dariusturcu.backend.service.GameSessionService;
import org.dariusturcu.backend.service.PlacementPreviewGate;
import org.dariusturcu.backend.service.GameSongList;
import org.dariusturcu.backend.service.GroupService;
import org.dariusturcu.backend.service.PlaylistAccessService;
import org.dariusturcu.backend.service.PlaylistExpansionService;
import org.dariusturcu.backend.service.SessionResultsStore;
import org.dariusturcu.backend.repository.StoredSessionResultsRepository;
import tools.jackson.databind.json.JsonMapper;
import org.dariusturcu.backend.difficulty.DifficultyBand;
import org.dariusturcu.backend.difficulty.DifficultyTunedSongSelector;
import org.dariusturcu.backend.difficulty.SongDifficultyScorer;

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
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.client.RestClient;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.sql.SQLException;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Races concurrent placeBet calls against Postgres unique constraints; omits class-level
 * @Transactional so worker threads observe committed state.
 */
@Testcontainers
@SpringBootTest(classes = GameSessionBettingConcurrencyIntegrationTest.JpaTestConfig.class)
class GameSessionBettingConcurrencyIntegrationTest {

    private static final int CONCURRENT_ATTEMPTS_PER_ELIGIBLE_BETTOR = 2;
    private static final int CONCURRENT_GROUP_JOIN_ATTEMPTS = 2;
    private static final int CONCURRENT_LEAVE_ATTEMPTS = 2;
    private static final int CONCURRENCY_TEST_TIMEOUT_SECONDS = 10;
    private static final int CONCURRENT_LOCK_IN_ATTEMPTS = 2;
    private static final int BETTING_WINDOW_SECONDS = 30;
    private static final int ACTIVE_PLAYER_PLACED_POSITION = 1;
    private static final int BET_POSITION = 0;
    private static final int LOCK_WAIT_MILLISECONDS = 500;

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
        DifficultyTunedSongSelector difficultySelector() {
            return new DifficultyTunedSongSelector(
                    org.mockito.Mockito.mock(org.dariusturcu.backend.difficulty.PreparedDifficultyService.class));
        }

        @Bean
        PlaylistExpansionService playlistExpansionService() {
            return new PlaylistExpansionService(RestClient.create());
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
    private GroupRepository groupRepository;
    @Autowired
    private MemberRepository memberRepository;
    @Autowired
    private GameSessionService gameSessionService;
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
    private BetRepository betRepository;
    @Autowired
    private PlatformTransactionManager transactionManager;

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    private User persistUser(String username) {
        User user = new User();
        user.setUsername(username);
        user.setRole(Role.USER);
        user.setAuthProvider(AuthProvider.LOCAL);
        return userRepository.save(user);
    }

    private void authenticateAs(User user) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(new UserPrincipal(user), null, null));
    }

    private GameSession startFourPlayerSession(String label) {
        User admin = persistUser(label + "-admin-" + System.nanoTime());
        User dj = persistUser(label + "-dj-" + System.nanoTime());
        User bettorOne = persistUser(label + "-bettor-one-" + System.nanoTime());
        User bettorTwo = persistUser(label + "-bettor-two-" + System.nanoTime());

        authenticateAs(admin);
        GroupDetailDTO createdGroup = groupService.createGroup(new CreateGroupRequest(null, null));
        for (User member : List.of(dj, bettorOne, bettorTwo)) {
            authenticateAs(member);
            groupService.joinGroup(new JoinGroupRequest(createdGroup.inviteCode(), null, null, null));
        }

        Playlist playlist = new Playlist();
        playlist.setName(label + " Playlist");
        playlist.setColor("889900");
        playlist.setInviteCode(label + "-playlist-" + System.nanoTime());
        playlist.setOwner(admin);
        Playlist savedPlaylist = playlistRepository.save(playlist);
        int startableSongCount = 20;
        for (int songIndex = 0; songIndex < startableSongCount; songIndex++) {
            Song song = new Song();
            song.setTitle(label + " Song " + songIndex);
            song.setReleaseYear(1970 + songIndex);
            song.setYoutubeId(label + "-yt-" + songIndex);
            savedPlaylist.addSong(song);
            song.setAddedBy(admin);
            Song savedSong = songRepository.save(song);
            SongArtist artist = new SongArtist();
            artist.setSong(savedSong);
            artist.setName(label + " Artist " + songIndex);
            artist.setRole(ArtistRole.MAIN);
            artist.setDisplayOrder(0);
            savedSong.getArtists().add(artist);
            songRepository.save(savedSong);
        }
        // Explicitly save Playlist since savedPlaylist is detached in this non-transactional test.
        playlistRepository.save(savedPlaylist);

        authenticateAs(admin);
        groupService.updateGroupSettings(createdGroup.id(), new UpdateGroupSettingsRequest(
                Set.of(savedPlaylist.getId()), DjMode.ROTATING, 5, null));
        groupService.startGameSession(createdGroup.id());
        SecurityContextHolder.clearContext();

        return gameSessionRepository.findByGroupId(createdGroup.id()).orElseThrow();
    }

    private int activePlayerTimelineSize(Long activePlayerId) {
        return new TransactionTemplate(transactionManager).execute(status ->
                playerRepository.findById(activePlayerId).orElseThrow().getTimeline().size());
    }

    private Instant openBettingWithACorrectPlacement(Round round) {
        int roundSongReleaseYear = round.getSong().getReleaseYear();
        int correctPosition = new TransactionTemplate(transactionManager).execute(status ->
                (int) playerRepository.findById(round.getActivePlayer().getId()).orElseThrow().getTimeline().stream()
                        .filter(card -> card.getReleaseYear() < roundSongReleaseYear)
                        .count());
        Instant bettingWindowEndsAt = Instant.now().truncatedTo(ChronoUnit.MICROS).plusSeconds(BETTING_WINDOW_SECONDS);
        round.setPlacedPosition(correctPosition);
        round.setPlacementCorrect(true);
        round.setLockedInAt(Instant.now().truncatedTo(ChronoUnit.MICROS));
        round.setStatus(RoundStatus.BETTING);
        round.setBettingWindowEndsAt(bettingWindowEndsAt);
        roundRepository.save(round);
        return bettingWindowEndsAt;
    }

    @Test
    void theLastSkipAndTheBettingWindowTimerFiringTogetherScoreTheRoundOnce() throws Exception {
        GameSession session = startFourPlayerSession("reveal-race");
        Long sessionId = session.getId();
        Round round = roundRepository.findTopBySessionOrderByRoundNumberDesc(session).orElseThrow();
        Long activePlayerId = round.getActivePlayer().getId();
        int timelineSizeBefore = activePlayerTimelineSize(activePlayerId);

        List<Player> playersByTurnOrder = playerRepository.findBySessionOrderByTurnOrderAsc(session);
        Player lastUndecidedBettor = playersByTurnOrder.get(2);
        lastUndecidedBettor.setTokenCount(1);
        playerRepository.save(lastUndecidedBettor);
        Player bettorWithoutToken = playersByTurnOrder.get(3);
        bettorWithoutToken.setTokenCount(0);
        playerRepository.save(bettorWithoutToken);
        Instant bettingWindowEndsAt = openBettingWithACorrectPlacement(round);
        Long lastUndecidedUserId = lastUndecidedBettor.getUser().getId();

        ExecutorService executorService = Executors.newFixedThreadPool(2);
        CountDownLatch startLatch = new CountDownLatch(1);
        try {
            Future<?> lastSkip = executorService.submit(() -> {
                startLatch.await();
                gameSessionService.skipBetting(sessionId, lastUndecidedUserId);
                return null;
            });
            Future<?> bettingWindowTimer = executorService.submit(() -> {
                startLatch.await();
                gameSessionService.revealEffect(round.getId(), bettingWindowEndsAt);
                return null;
            });
            startLatch.countDown();

            for (Future<?> transition : List.of(lastSkip, bettingWindowTimer)) {
                assertThatCode(() -> transition.get(CONCURRENCY_TEST_TIMEOUT_SECONDS, TimeUnit.SECONDS))
                        .doesNotThrowAnyException();
            }
        } finally {
            executorService.shutdownNow();
        }

        assertThat(roundRepository.findById(round.getId()).orElseThrow().getStatus()).isEqualTo(RoundStatus.SCORED);
        assertThat(activePlayerTimelineSize(activePlayerId)).isEqualTo(timelineSizeBefore + 1);
    }

    @Test
    void aDoubleClickedLockInIsAcceptedOnce() throws Exception {
        GameSession session = startFourPlayerSession("lock-in-race");
        Long sessionId = session.getId();
        Round round = roundRepository.findTopBySessionOrderByRoundNumberDesc(session).orElseThrow();
        Long activeUserId = round.getActivePlayer().getUser().getId();

        ExecutorService executorService = Executors.newFixedThreadPool(CONCURRENT_LOCK_IN_ATTEMPTS);
        CountDownLatch startLatch = new CountDownLatch(1);
        AtomicInteger acceptedCount = new AtomicInteger(0);
        AtomicInteger rejectedCount = new AtomicInteger(0);
        try {
            List<Future<?>> lockIns = new java.util.ArrayList<>();
            for (int attempt = 0; attempt < CONCURRENT_LOCK_IN_ATTEMPTS; attempt++) {
                lockIns.add(executorService.submit(() -> {
                    startLatch.await();
                    try {
                        gameSessionService.lockInPlacement(sessionId, activeUserId, new PlaceCardRequest(0));
                        acceptedCount.incrementAndGet();
                    } catch (ConflictException alreadyLockedIn) {
                        rejectedCount.incrementAndGet();
                    }
                    return null;
                }));
            }
            startLatch.countDown();
            for (Future<?> lockIn : lockIns) {
                lockIn.get(CONCURRENCY_TEST_TIMEOUT_SECONDS, TimeUnit.SECONDS);
            }
        } finally {
            executorService.shutdownNow();
        }

        assertThat(acceptedCount.get()).isEqualTo(1);
        assertThat(rejectedCount.get()).isEqualTo(CONCURRENT_LOCK_IN_ATTEMPTS - 1);
    }

    @Test
    void exactlyOneOfSeveralSimultaneousBetsOnTheSameGapIsAcceptedAndTheOthersLoseNothing() throws InterruptedException {
        GameSession session = startFourPlayerSession("betting-race");
        Long sessionId = session.getId();
        Round round = roundRepository.findTopBySessionOrderByRoundNumberDesc(session).orElseThrow();

        List<Player> playersByTurnOrder = playerRepository.findBySessionOrderByTurnOrderAsc(session);
        Player bettorOnePlayer = playersByTurnOrder.get(2);
        Player bettorTwoPlayer = playersByTurnOrder.get(3);
        bettorOnePlayer.setTokenCount(1);
        bettorTwoPlayer.setTokenCount(1);
        playerRepository.save(bettorOnePlayer);
        playerRepository.save(bettorTwoPlayer);

        round.setPlacedPosition(ACTIVE_PLAYER_PLACED_POSITION);
        round.setStatus(RoundStatus.BETTING);
        round.setBettingWindowEndsAt(Instant.now().plusSeconds(BETTING_WINDOW_SECONDS));
        roundRepository.save(round);

        Long bettorOneUserId = bettorOnePlayer.getUser().getId();
        Long bettorTwoUserId = bettorTwoPlayer.getUser().getId();
        int totalThreads = CONCURRENT_ATTEMPTS_PER_ELIGIBLE_BETTOR * 2;
        ExecutorService executorService = Executors.newFixedThreadPool(totalThreads);
        CountDownLatch startLatch = new CountDownLatch(1);
        CountDownLatch doneLatch = new CountDownLatch(totalThreads);
        AtomicInteger acceptedCount = new AtomicInteger(0);

        for (int attempt = 0; attempt < CONCURRENT_ATTEMPTS_PER_ELIGIBLE_BETTOR; attempt++) {
            executorService.submit(() -> runBetAttempt(sessionId, bettorOneUserId, startLatch, doneLatch, acceptedCount));
            executorService.submit(() -> runBetAttempt(sessionId, bettorTwoUserId, startLatch, doneLatch, acceptedCount));
        }
        startLatch.countDown();
        boolean completedInTime = doneLatch.await(CONCURRENCY_TEST_TIMEOUT_SECONDS, TimeUnit.SECONDS);
        executorService.shutdownNow();

        assertThat(completedInTime).isTrue();
        assertThat(acceptedCount.get()).isEqualTo(1);

        List<Bet> betsOnTheGap = betRepository.findByRoundId(round.getId());
        assertThat(betsOnTheGap).hasSize(1);
        assertThat(betsOnTheGap.get(0).getPosition()).isEqualTo(BET_POSITION);
        Player finalBettorOne = playerRepository.findById(bettorOnePlayer.getId()).orElseThrow();
        Player finalBettorTwo = playerRepository.findById(bettorTwoPlayer.getId()).orElseThrow();

        boolean bettorOneWonTheRace = betsOnTheGap.get(0).getPlayer().getId().equals(bettorOnePlayer.getId());
        if (bettorOneWonTheRace) {
            assertThat(finalBettorOne.getTokenCount()).isZero();
            assertThat(finalBettorTwo.getTokenCount()).isEqualTo(1);
        } else {
            assertThat(finalBettorTwo.getTokenCount()).isZero();
            assertThat(finalBettorOne.getTokenCount()).isEqualTo(1);
        }
    }

    @Test
    void groupCapacityHoldsUnderConcurrentJoins() throws Exception {
        User admin = persistUser("group-join-race-admin-" + System.nanoTime());
        authenticateAs(admin);
        GroupDetailDTO createdGroup = groupService.createGroup(new CreateGroupRequest(null, null));

        int membersNeededBeforeRace = Group.MAX_ROOM_MEMBERS - CONCURRENT_GROUP_JOIN_ATTEMPTS;
        for (int memberNumber = 0; memberNumber < membersNeededBeforeRace; memberNumber++) {
            User existingMember = persistUser("group-join-race-member-" + memberNumber + "-" + System.nanoTime());
            authenticateAs(existingMember);
            groupService.joinGroup(new JoinGroupRequest(createdGroup.inviteCode(), null, null, null));
        }

        User firstConcurrentMember = persistUser("group-join-race-first-" + System.nanoTime());
        User secondConcurrentMember = persistUser("group-join-race-second-" + System.nanoTime());
        ExecutorService executorService = Executors.newFixedThreadPool(CONCURRENT_GROUP_JOIN_ATTEMPTS);
        CountDownLatch startLatch = new CountDownLatch(1);

        try {
            Future<Boolean> firstJoin = executorService.submit(() -> joinWhenRaceStarts(
                    firstConcurrentMember, createdGroup.inviteCode(), startLatch));
            Future<Boolean> secondJoin = executorService.submit(() -> joinWhenRaceStarts(
                    secondConcurrentMember, createdGroup.inviteCode(), startLatch));
            startLatch.countDown();

            int successfulJoinCount = 0;
            for (Future<Boolean> joinAttempt : List.of(firstJoin, secondJoin)) {
                if (joinAttempt.get(CONCURRENCY_TEST_TIMEOUT_SECONDS, TimeUnit.SECONDS)) {
                    successfulJoinCount++;
                }
            }

            assertThat(successfulJoinCount).isEqualTo(1);
            assertThat(memberRepository.countByGroupId(createdGroup.id())).isEqualTo(Group.MAX_ROOM_MEMBERS);
        } finally {
            executorService.shutdownNow();
            SecurityContextHolder.clearContext();
        }
    }

    @Test
    void anAdminAndAMemberLeavingAtTheSameMomentBothSucceed() throws Exception {
        User admin = persistUser("leave-race-admin-" + System.nanoTime());
        User member = persistUser("leave-race-member-" + System.nanoTime());
        authenticateAs(admin);
        GroupDetailDTO createdGroup = groupService.createGroup(new CreateGroupRequest(null, null));
        authenticateAs(member);
        groupService.joinGroup(new JoinGroupRequest(createdGroup.inviteCode(), null, null, null));
        SecurityContextHolder.clearContext();

        ExecutorService executorService = Executors.newFixedThreadPool(CONCURRENT_LEAVE_ATTEMPTS);
        CountDownLatch startLatch = new CountDownLatch(1);
        try {
            List<Future<?>> leaves = List.of(
                    executorService.submit(() -> leaveWhenRaceStarts(admin, createdGroup.id(), startLatch)),
                    executorService.submit(() -> leaveWhenRaceStarts(member, createdGroup.id(), startLatch)));
            startLatch.countDown();

            for (Future<?> leave : leaves) {
                assertThatCode(() -> leave.get(CONCURRENCY_TEST_TIMEOUT_SECONDS, TimeUnit.SECONDS))
                        .doesNotThrowAnyException();
            }
            assertThat(memberRepository.countByGroupId(createdGroup.id())).isZero();
        } finally {
            executorService.shutdownNow();
        }
    }

    private void leaveWhenRaceStarts(User user, Long groupId, CountDownLatch startLatch) {
        try {
            startLatch.await();
            authenticateAs(user);
            groupService.leaveGroup(groupId);
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Concurrent leave was interrupted", exception);
        } finally {
            SecurityContextHolder.clearContext();
        }
    }

    @Test
    void aBetOnATakenSpotIsRefusedWithAReasonAndKeepsTheToken() {
        GameSession session = startFourPlayerSession("taken-spot");
        List<Player> bettors = openBettingForTheLastTwoPlayers(session);
        Player lateBettor = bettors.getLast();
        gameSessionService.placeBet(session.getId(), bettors.getFirst().getUser().getId(), BET_POSITION);

        assertThatThrownBy(() -> gameSessionService.placeBet(session.getId(), lateBettor.getUser().getId(), BET_POSITION))
                .isInstanceOf(ConflictException.class)
                .hasMessage("Another player already bet on this spot");

        assertThat(playerRepository.findById(lateBettor.getId()).orElseThrow().getTokenCount()).isEqualTo(1);
    }

    @Test
    void bettingClosesWhenTheLastUndecidedPlayerLeaves() {
        GameSession session = startFourPlayerSession("undecided-leaves");
        List<Player> bettors = openBettingForTheLastTwoPlayers(session);
        Long roundId = roundRepository.findTopBySessionOrderByRoundNumberDesc(session).orElseThrow().getId();
        gameSessionService.skipBetting(session.getId(), bettors.getFirst().getUser().getId());
        assertThat(roundRepository.findById(roundId).orElseThrow().getStatus()).isEqualTo(RoundStatus.BETTING);

        authenticateAs(bettors.getLast().getUser());
        gameSessionService.leaveGame(session.getId(), bettors.getLast().getUser().getId());

        assertThat(roundRepository.findById(roundId).orElseThrow().getStatus()).isEqualTo(RoundStatus.SCORED);
    }

    @Test
    void aPromotionWaitsForAChangeOfTheTvAndThenRefusesTheTv() throws Exception {
        User admin = persistUser("promotion-race-admin-" + System.nanoTime());
        User otherUser = persistUser("promotion-race-other-" + System.nanoTime());
        authenticateAs(admin);
        GroupDetailDTO createdGroup = groupService.createGroup(new CreateGroupRequest(null, null));
        authenticateAs(otherUser);
        groupService.joinGroup(new JoinGroupRequest(createdGroup.inviteCode(), null, null, null));
        SecurityContextHolder.clearContext();
        Long otherMemberId = memberRepository.findByUser(otherUser).orElseThrow().getId();

        ExecutorService executorService = Executors.newSingleThreadExecutor();
        try {
            Future<?> promotion = new TransactionTemplate(transactionManager).execute(status -> {
                Group lockedGroup = groupRepository.findByIdForUpdate(createdGroup.id()).orElseThrow();
                Future<?> startedPromotion = executorService.submit(() -> {
                    authenticateAs(admin);
                    groupService.promoteMember(createdGroup.id(), otherMemberId);
                });
                assertThatThrownBy(() -> startedPromotion.get(LOCK_WAIT_MILLISECONDS, TimeUnit.MILLISECONDS))
                        .isInstanceOf(TimeoutException.class);
                lockedGroup.setTvMemberId(otherMemberId);
                return startedPromotion;
            });

            assertThatThrownBy(() -> promotion.get(CONCURRENCY_TEST_TIMEOUT_SECONDS, TimeUnit.SECONDS))
                    .hasCauseInstanceOf(ConflictException.class);
        } finally {
            executorService.shutdownNow();
        }
    }

    private List<Player> openBettingForTheLastTwoPlayers(GameSession session) {
        Round round = roundRepository.findTopBySessionOrderByRoundNumberDesc(session).orElseThrow();
        List<Player> playersByTurnOrder = playerRepository.findBySessionOrderByTurnOrderAsc(session);
        List<Player> bettors = playersByTurnOrder.subList(2, playersByTurnOrder.size());
        bettors.forEach(bettor -> bettor.setTokenCount(1));
        playerRepository.saveAll(bettors);
        round.setPlacedPosition(ACTIVE_PLAYER_PLACED_POSITION);
        round.setPlacementCorrect(true);
        round.setLockedInAt(Instant.now().truncatedTo(ChronoUnit.MICROS));
        round.setStatus(RoundStatus.BETTING);
        round.setBettingWindowEndsAt(Instant.now().plusSeconds(BETTING_WINDOW_SECONDS));
        roundRepository.save(round);
        return bettors;
    }

    @Test
    void theInvitePreviewStillReadsAGroupOutsideAnyWriteTransaction() {
        User admin = persistUser("invite-preview-admin-" + System.nanoTime());
        authenticateAs(admin);
        GroupDetailDTO createdGroup = groupService.createGroup(new CreateGroupRequest(null, null));
        SecurityContextHolder.clearContext();

        GroupInvitePreviewDTO preview = groupService.getInvitePreview(createdGroup.inviteCode());

        assertThat(preview.memberCount()).isEqualTo(1);
    }

    private boolean joinWhenRaceStarts(User user, String inviteCode, CountDownLatch startLatch) {
        try {
            startLatch.await();
            authenticateAs(user);
            groupService.joinGroup(new JoinGroupRequest(inviteCode, null, null, null));
            return true;
        } catch (ConflictException exception) {
            return false;
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Concurrent join attempt was interrupted", exception);
        } finally {
            SecurityContextHolder.clearContext();
        }
    }

    private void runBetAttempt(Long sessionId, Long userId, CountDownLatch startLatch, CountDownLatch doneLatch,
                                AtomicInteger acceptedCount) {
        try {
            startLatch.await();
            gameSessionService.placeBet(sessionId, userId, BET_POSITION);
            acceptedCount.incrementAndGet();
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
        } finally {
            doneLatch.countDown();
        }
    }
}
