package org.dariusturcu.backend.history;

import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.model.group.Group;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.LeaderboardEntryDTO;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.PlayerResultDTO;
import org.dariusturcu.backend.model.session.PlayerStatus;
import org.dariusturcu.backend.model.session.SessionResultsDTO;
import org.dariusturcu.backend.model.user.AuthProvider;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.GroupRepository;
import org.dariusturcu.backend.repository.RoundRepository;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

@Testcontainers
class PlayerCountIntegrationTest {

    private static final int WIN_TARGET = 5;
    private static final UUID SHARED_LAPTOP = UUID.randomUUID();
    private static final UUID PHONE = UUID.randomUUID();
    private static final UUID OTHER_PHONE = UUID.randomUUID();

    @Container
    static final PostgreSQLContainer<?> database = new PostgreSQLContainer<>("pgvector/pgvector:pg18");
    private static JdbcTemplate core;

    private GameHistoryService history;
    private PlayerCountService playerCount;
    private User host;
    private User friend;

    @BeforeAll
    static void migrate() {
        var source = new DriverManagerDataSource(database.getJdbcUrl(), database.getUsername(), database.getPassword());
        Flyway.configure().dataSource(source).locations("classpath:db/migration").load().migrate();
        core = new JdbcTemplate(source);
    }

    @BeforeEach
    void fixture() {
        core.execute("TRUNCATE game_summaries, game_sessions, groups, users CASCADE");
        RoundRepository rounds = mock(RoundRepository.class);
        when(rounds.findBySessionOrderByRoundNumberAsc(any())).thenReturn(List.of());
        GroupRepository groups = mock(GroupRepository.class);
        when(groups.findById(any())).thenReturn(Optional.of(new Group()));
        history = new GameHistoryService(core, rounds, groups);
        playerCount = new PlayerCountService(core);
        host = user("Host", AuthProvider.LOCAL);
        friend = user("Friend", AuthProvider.GOOGLE);
    }

    @Test
    void nobodyHasPlayedBeforeTheFirstGame() {
        assertThat(playerCount.count()).isEqualTo(new PlayerCount(0, 0, 0, List.of()));
    }

    @Test
    void aGuestWhoReturnsOnTheSameDeviceCountsOnce() {
        play(GameHistoryService.TARGET_REACHED, seat(host, SHARED_LAPTOP), seat(guest("Ana"), PHONE));
        play(GameHistoryService.TARGET_REACHED, seat(host, SHARED_LAPTOP), seat(guest("Ana B"), PHONE), seat(guest("Dan"), OTHER_PHONE));

        assertThat(playerCount.count()).isEqualTo(new PlayerCount(3, 1, 2, List.of()));
    }

    @Test
    void accountsAndGuestsThatShareADeviceAreOnePerson() {
        play(GameHistoryService.SONGS_EXHAUSTED, seat(host, SHARED_LAPTOP), seat(friend, SHARED_LAPTOP), seat(guest("Host again"), SHARED_LAPTOP));
        // The same account on a second device links that device to the same person.
        play(GameHistoryService.SONGS_EXHAUSTED, seat(host, PHONE), seat(guest("On the phone"), PHONE));

        assertThat(playerCount.count()).isEqualTo(new PlayerCount(1, 2, 2, List.of()));
    }

    @Test
    void anUnfinishedGameCountsNobodyAndKeepsNoDevice() {
        play(GameHistoryService.INTERRUPTED, seat(host, SHARED_LAPTOP), seat(guest("Ana"), PHONE));

        assertThat(playerCount.count().estimatedPlayers()).isZero();
        assertThat(storedDevices()).isZero();
    }

    @Test
    void aPlayerWithNoDeviceCountsOnlyWithAnAccount() {
        play(GameHistoryService.TARGET_REACHED, seat(host, null), seat(guest("Ana"), null));

        assertThat(playerCount.count()).isEqualTo(new PlayerCount(1, 1, 0, List.of()));
    }

    @Test
    void aTestAccountIsLeftOutUntilItIsUnmarked() {
        play(GameHistoryService.TARGET_REACHED, seat(host, SHARED_LAPTOP), seat(friend, PHONE));

        playerCount.markTestAccount(" friend ");
        assertThat(playerCount.count()).isEqualTo(new PlayerCount(1, 1, 0,
                List.of(new PlayerCount.TestAccount(friend.getId(), "Friend"))));

        playerCount.unmarkTestAccount(friend.getId());
        assertThat(playerCount.count()).isEqualTo(new PlayerCount(2, 2, 0, List.of()));
    }

    @Test
    void aGuestOnTheDeviceOfATestAccountIsLeftOut() {
        play(GameHistoryService.TARGET_REACHED, seat(host, SHARED_LAPTOP), seat(friend, PHONE));
        play(GameHistoryService.TARGET_REACHED, seat(guest("Friend again"), PHONE), seat(guest("Ana"), OTHER_PHONE));

        playerCount.markTestAccount("friend");
        assertThat(playerCount.count()).isEqualTo(new PlayerCount(2, 1, 1,
                List.of(new PlayerCount.TestAccount(friend.getId(), "Friend"))));

        playerCount.unmarkTestAccount(friend.getId());
        assertThat(playerCount.count()).isEqualTo(new PlayerCount(3, 2, 2, List.of()));
    }

    @Test
    void onlyAnExistingAccountCanBeATestAccount() {
        guest("Ana");

        assertThatThrownBy(() -> playerCount.markTestAccount("nobody")).isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> playerCount.markTestAccount("Ana")).isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void theDeviceIsStoredOnlyAsAHashAndGoesAwayWithTheAccount() {
        play(GameHistoryService.TARGET_REACHED, seat(host, SHARED_LAPTOP), seat(friend, PHONE));
        assertThat(core.queryForList("SELECT device_hash FROM game_participant_summaries", String.class))
                .containsExactlyInAnyOrder(PlayerCountService.hash(SHARED_LAPTOP), PlayerCountService.hash(PHONE))
                .noneMatch(storedHash -> storedHash.contains(PHONE.toString()));

        history.deleted(new AccountHistoryDeleted(friend.getId()));

        assertThat(storedDevices()).isEqualTo(1);
        assertThat(playerCount.count().estimatedPlayers()).isEqualTo(1);
    }

    @Test
    void someoneOutsideTheGameCannotAddADevice() {
        long sessionId = storedSession(host);

        playerCount.recordDevice(sessionId, friend.getId(), PHONE);

        assertThat(core.queryForObject("SELECT count(*) FROM game_player_devices", Integer.class)).isZero();
    }

    private record Seat(User user, UUID deviceId) {
    }

    private static Seat seat(User user, UUID deviceId) {
        return new Seat(user, deviceId);
    }

    private void play(String endingReason, Seat... seats) {
        long sessionId = storedSession(List.of(seats).stream().map(Seat::user).toArray(User[]::new));
        GameSession session = new GameSession();
        session.setId(sessionId);
        session.setGroupId(sessionId);
        session.setCreatedAt(Instant.now());
        session.setWinConditionCardCount(WIN_TARGET);
        for (Seat seat : seats) {
            if (seat.deviceId() != null) {
                playerCount.recordDevice(sessionId, seat.user().getId(), seat.deviceId());
            }
            Player player = new Player();
            player.setId(seat.user().getId());
            player.setUser(seat.user());
            player.setDisplayName(seat.user().getUsername());
            player.setStatus(PlayerStatus.ACTIVE);
            session.addPlayer(player);
        }
        history.completed(new GameCompleted(session, results(session), endingReason));
        core.update("DELETE FROM players WHERE session_id = ?", sessionId);
        core.update("DELETE FROM game_sessions WHERE id = ?", sessionId);
    }

    private long storedSession(User... users) {
        String code = Long.toString(System.nanoTime(), Character.MAX_RADIX);
        Long groupId = core.queryForObject("""
                INSERT INTO groups(invite_code, join_code, status, dj_mode, win_condition_card_count, created_at)
                VALUES (?, ?, 'IN_SESSION', 'ROTATING', ?, now()) RETURNING id
                """, Long.class, code, code.substring(code.length() - 4), WIN_TARGET);
        Long sessionId = core.queryForObject("""
                INSERT INTO game_sessions(group_id, status, dj_mode, win_condition_card_count, current_round_number, created_at)
                VALUES (?, 'IN_PROGRESS', 'ROTATING', ?, 1, now()) RETURNING id
                """, Long.class, groupId, WIN_TARGET);
        for (User user : users) {
            core.update("""
                    INSERT INTO players(session_id, user_id, display_name, turn_order, token_count, status, is_connected,
                        total_artists_guessed, total_titles_guessed)
                    VALUES (?, ?, ?, 0, 0, 'ACTIVE', TRUE, 0, 0)
                    """, sessionId, user.getId(), user.getUsername());
        }
        return sessionId;
    }

    private static SessionResultsDTO results(GameSession session) {
        List<PlayerResultDTO> ranking = session.getPlayers().stream()
                .map(player -> new PlayerResultDTO(player.getId(), player.getDisplayName(), 1, 1, null, 0)).toList();
        List<LeaderboardEntryDTO> guesses = session.getPlayers().stream()
                .map(player -> new LeaderboardEntryDTO(player.getId(), player.getDisplayName(), 0, 1, null, 0)).toList();
        return new SessionResultsDTO(session.getGroupId(), ranking, guesses, guesses);
    }

    private int storedDevices() {
        return core.queryForObject("SELECT count(device_hash) FROM game_participant_summaries", Integer.class);
    }

    private User guest(String name) {
        return user(name, AuthProvider.GUEST);
    }

    private User user(String name, AuthProvider authProvider) {
        User user = new User();
        user.setId(core.queryForObject("INSERT INTO users(username, auth_provider) VALUES (?, ?) RETURNING id",
                Long.class, name, authProvider.name()));
        user.setUsername(name);
        user.setAuthProvider(authProvider);
        return user;
    }
}
