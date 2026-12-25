package org.dariusturcu.backend.group;

import org.dariusturcu.backend.model.group.CreateGroupRequest;
import org.dariusturcu.backend.model.group.Group;
import org.dariusturcu.backend.model.group.GroupDetailDTO;
import org.dariusturcu.backend.model.group.MemberDTO;
import org.dariusturcu.backend.model.group.PlayMode;
import org.dariusturcu.backend.model.group.UpdateGroupSettingsRequest;
import org.dariusturcu.backend.model.playlist.Playlist;
import org.dariusturcu.backend.model.playlist.PlaylistMembership;
import org.dariusturcu.backend.model.user.AuthProvider;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.ratelimit.RateLimitTestSupport;
import org.dariusturcu.backend.ratelimit.RateLimitingFilter;
import org.dariusturcu.backend.repository.MemberRepository;
import org.dariusturcu.backend.repository.PlaylistRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.UserPrincipal;
import org.dariusturcu.backend.service.GroupService;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.time.Instant;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Fills a room over the guest join route, the way a party behind one home address does. */
@Testcontainers
@AutoConfigureMockMvc
@SpringBootTest
class RoomCapacityIntegrationTest {

    private static final String FRONTEND_URL = "http://localhost:3000";
    private static final String HOME_ADDRESS = "203.0.113.7";
    private static final int INVITE_CODE_LENGTH = 8;

    @Container
    static final PostgreSQLContainer<?> transactionalDatabase = new PostgreSQLContainer<>("pgvector/pgvector:pg18");

    @Container
    static final PostgreSQLContainer<?> analyticsDatabase = new PostgreSQLContainer<>("postgres:18");

    @DynamicPropertySource
    static void registerContextProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", transactionalDatabase::getJdbcUrl);
        registry.add("spring.datasource.username", transactionalDatabase::getUsername);
        registry.add("spring.datasource.password", transactionalDatabase::getPassword);
        registry.add("spring.flyway.enabled", () -> false);
        registry.add("analytics.datasource.url", analyticsDatabase::getJdbcUrl);
        registry.add("analytics.datasource.username", analyticsDatabase::getUsername);
        registry.add("analytics.datasource.password", analyticsDatabase::getPassword);
        registry.add("jwt.secret", () -> "room-capacity-test-signing-secret-of-sufficient-length");
        registry.add("ai.service.internal-api-key", () -> "room-capacity-test-internal-api-key");
        registry.add("spring.security.oauth2.client.registration.google.client-id", () -> "room-capacity-test-client");
        registry.add("spring.security.oauth2.client.registration.google.client-secret", () -> "room-capacity-test-secret");
        registry.add("app.oauth2.redirect-uri", () -> FRONTEND_URL + "/oauth2/redirect");
        registry.add("frontend.url", () -> FRONTEND_URL);
        registry.add("frontend.allowed-origins", () -> FRONTEND_URL);
        registry.add("play-mode.remote-allowlist", () -> "*");
    }

    @BeforeAll
    static void migrateTransactionalSchema() {
        Flyway.configure()
                .dataSource(
                        transactionalDatabase.getJdbcUrl(),
                        transactionalDatabase.getUsername(),
                        transactionalDatabase.getPassword())
                .load()
                .migrate();
    }

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private GroupService groupService;
    @Autowired
    private PlaylistRepository playlistRepository;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private MemberRepository memberRepository;
    @Autowired
    private RateLimitingFilter rateLimitingFilter;

    private User savedHost;

    @BeforeEach
    void resetLimits() {
        RateLimitTestSupport.reset(rateLimitingFilter);
    }

    @AfterEach
    void signOut() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void sixteenPlayersFromOneAddressJoinARoomAndTheSeventeenthIsRefused() throws Exception {
        GroupDetailDTO group = createHostedGroup();
        choosePlaylist(group.id());

        for (int memberCount = 2; memberCount <= Group.MAX_ROOM_MEMBERS; memberCount++) {
            joinAsGuest(group.joinCode(), "Guest " + memberCount).andExpect(status().isOk());
        }

        joinAsGuest(group.joinCode(), "One too many")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value("This game is full"));
        assertThat(memberRepository.countByGroupId(group.id())).isEqualTo(Group.MAX_ROOM_MEMBERS);
    }

    @Test
    void aRoomLargerThanTheRemoteLimitCannotSwitchToRemote() throws Exception {
        GroupDetailDTO group = createHostedGroup();
        for (int memberCount = 2; memberCount <= Group.MAX_REMOTE_MEMBERS + 1; memberCount++) {
            joinAsGuest(group.joinCode(), "Guest " + memberCount).andExpect(status().isOk());
        }

        signInHost();
        assertThatThrownBy(() -> groupService.updateGroupSettings(
                group.id(), new UpdateGroupSettingsRequest(null, null, null, null, null, PlayMode.REMOTE)))
                .hasMessage("Remote play holds at most " + Group.MAX_REMOTE_MEMBERS + " players");
    }

    @Test
    void guestsWithTheSameNameBothJoinAndKeepThatName() throws Exception {
        GroupDetailDTO group = createHostedGroup();

        joinAsGuest(group.joinCode(), "Alex").andExpect(status().isOk());
        joinAsGuest(group.joinCode(), "alex").andExpect(status().isOk());

        signInHost();
        assertThat(groupService.getGroup(group.id()).members())
                .extracting(MemberDTO::displayName)
                .contains("Alex", "alex");
    }

    private GroupDetailDTO createHostedGroup() {
        User host = new User();
        host.setUsername("host-" + System.nanoTime());
        host.setEmail(host.getUsername() + "@example.test");
        host.setPassword("unused");
        host.setAuthProvider(AuthProvider.LOCAL);
        host.setRole(Role.USER);
        savedHost = userRepository.save(host);
        signInHost();
        return groupService.createGroup(new CreateGroupRequest(null, null));
    }

    // A lobby with a playlist chosen needs a viewer to describe it, which an anonymous join lacks.
    private void choosePlaylist(Long groupId) {
        signInHost();
        Playlist playlist = new Playlist();
        playlist.setName("party-" + savedHost.getId());
        playlist.setColor("123456");
        playlist.setInviteCode(UUID.randomUUID().toString().substring(0, INVITE_CODE_LENGTH));
        playlist.setOwner(savedHost);
        PlaylistMembership membership = new PlaylistMembership();
        membership.setUser(savedHost);
        membership.setDisplayName(savedHost.getUsername());
        membership.setJoinedAt(Instant.now());
        playlist.addMembership(membership);
        Long playlistId = playlistRepository.save(playlist).getId();
        groupService.updateGroupSettings(groupId, new UpdateGroupSettingsRequest(Set.of(playlistId), null, null, null));
    }

    // A request through MockMvc clears the security context that the service calls read.
    private void signInHost() {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(new UserPrincipal(savedHost), null, null));
    }

    private ResultActions joinAsGuest(String joinCode, String name) throws Exception {
        return mockMvc.perform(post("/api/guest/join")
                .with(request -> {
                    request.setRemoteAddr(HOME_ADDRESS);
                    return request;
                })
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"code\":\"%s\",\"name\":\"%s\",\"pictureId\":\"fox\"}".formatted(joinCode, name)));
    }
}
