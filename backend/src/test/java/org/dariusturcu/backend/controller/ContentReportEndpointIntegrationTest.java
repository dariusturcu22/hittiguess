package org.dariusturcu.backend.controller;

import org.dariusturcu.backend.model.admin.AdminAuditAction;
import org.dariusturcu.backend.model.group.ChatMessage;
import org.dariusturcu.backend.model.group.DjMode;
import org.dariusturcu.backend.model.group.Group;
import org.dariusturcu.backend.model.group.GroupStatus;
import org.dariusturcu.backend.model.group.Member;
import org.dariusturcu.backend.model.moderation.ContentReportStatus;
import org.dariusturcu.backend.model.moderation.ContentReportTargetType;
import org.dariusturcu.backend.model.playlist.Playlist;
import org.dariusturcu.backend.model.playlist.PlaylistMembership;
import org.dariusturcu.backend.model.user.AuthProvider;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.ratelimit.RateLimitTestSupport;
import org.dariusturcu.backend.ratelimit.RateLimitingFilter;
import org.dariusturcu.backend.repository.AdminAuditLogRepository;
import org.dariusturcu.backend.repository.ChatMessageRepository;
import org.dariusturcu.backend.repository.ContentReportRepository;
import org.dariusturcu.backend.repository.GroupRepository;
import org.dariusturcu.backend.repository.PlaylistRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.UserPrincipal;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.time.Instant;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Testcontainers
@SpringBootTest
@AutoConfigureMockMvc
class ContentReportEndpointIntegrationTest {

    private static final String REPORT_BODY = "{\"message\":\"This is abusive\"}";
    private static final int REPORTS_ALLOWED_PER_MINUTE = 5;
    private static final long MISSING_ID = 999_999L;

    private static final String TRANSACTIONAL_DATABASE_IMAGE = "pgvector/pgvector:pg18";
    private static final String ANALYTICS_DATABASE_IMAGE = "postgres:18";
    private static final String PLACEHOLDER_JWT_SECRET = "matrix-test-signing-secret-of-sufficient-length";
    private static final String PLACEHOLDER_INTERNAL_API_KEY = "matrix-test-internal-api-key";
    private static final String PLACEHOLDER_OAUTH_CLIENT_ID = "matrix-test-oauth-client-id";
    private static final String PLACEHOLDER_OAUTH_CLIENT_SECRET = "matrix-test-oauth-client-secret";
    private static final String PLACEHOLDER_FRONTEND_URL = "http://localhost:3000";
    @Container
    static final PostgreSQLContainer<?> transactionalDatabase =
            new PostgreSQLContainer<>(TRANSACTIONAL_DATABASE_IMAGE);

    @Container
    static final PostgreSQLContainer<?> analyticsDatabase =
            new PostgreSQLContainer<>(ANALYTICS_DATABASE_IMAGE);

    @DynamicPropertySource
    static void registerContextProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", transactionalDatabase::getJdbcUrl);
        registry.add("spring.datasource.username", transactionalDatabase::getUsername);
        registry.add("spring.datasource.password", transactionalDatabase::getPassword);
        registry.add("spring.flyway.enabled", () -> false);
        registry.add("analytics.datasource.url", analyticsDatabase::getJdbcUrl);
        registry.add("analytics.datasource.username", analyticsDatabase::getUsername);
        registry.add("analytics.datasource.password", analyticsDatabase::getPassword);
        registry.add("jwt.secret", () -> PLACEHOLDER_JWT_SECRET);
        registry.add("ai.service.internal-api-key", () -> PLACEHOLDER_INTERNAL_API_KEY);
        registry.add("spring.security.oauth2.client.registration.google.client-id", () -> PLACEHOLDER_OAUTH_CLIENT_ID);
        registry.add("spring.security.oauth2.client.registration.google.client-secret", () -> PLACEHOLDER_OAUTH_CLIENT_SECRET);
        registry.add("app.oauth2.redirect-uri", () -> PLACEHOLDER_FRONTEND_URL + "/oauth2/redirect");
        registry.add("frontend.url", () -> PLACEHOLDER_FRONTEND_URL);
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
    private RateLimitingFilter rateLimitingFilter;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private PlaylistRepository playlistRepository;
    @Autowired
    private GroupRepository groupRepository;
    @Autowired
    private ChatMessageRepository chatMessageRepository;
    @Autowired
    private ContentReportRepository contentReportRepository;
    @Autowired
    private AdminAuditLogRepository adminAuditLogRepository;

    @BeforeEach
    void resetState() {
        RateLimitTestSupport.reset(rateLimitingFilter);
        contentReportRepository.deleteAll();
        adminAuditLogRepository.deleteAll();
    }

    @Test
    void guestIsRefusedEveryReportRoute() throws Exception {
        User guest = persistUser(unique("guest"), Role.USER);
        guest.setAuthProvider(AuthProvider.GUEST);
        report(guest, "/api/playlists/1/reports").andExpect(status().isForbidden());
        report(guest, "/api/users/1/reports").andExpect(status().isForbidden());
        report(guest, "/api/groups/1/chat/messages/1/reports").andExpect(status().isForbidden());
    }

    @Test
    void playlistReportNeedsReadAccessAndRefusesTheOwnerAndDuplicates() throws Exception {
        User owner = persistUser(unique("owner"), Role.USER);
        User viewer = persistUser(unique("viewer"), Role.USER);
        Playlist privatePlaylist = persistPlaylist(owner, false);
        Playlist publicPlaylist = persistPlaylist(owner, true);

        report(viewer, "/api/playlists/" + privatePlaylist.getId() + "/reports").andExpect(status().isForbidden());
        report(owner, "/api/playlists/" + publicPlaylist.getId() + "/reports").andExpect(status().isConflict());
        report(viewer, "/api/playlists/" + publicPlaylist.getId() + "/reports").andExpect(status().isCreated());
        report(viewer, "/api/playlists/" + publicPlaylist.getId() + "/reports").andExpect(status().isConflict());
        report(viewer, "/api/playlists/" + MISSING_ID + "/reports").andExpect(status().isNotFound());
        mockMvc.perform(post("/api/playlists/" + publicPlaylist.getId() + "/reports").with(csrf())
                        .with(authentication(authFor(viewer)))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"message\":\" \"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void userReportNeedsASharedGroupOrPlaylistOrAListedPlaylist() throws Exception {
        User target = persistUser(unique("target"), Role.USER);
        User stranger = persistUser(unique("stranger"), Role.USER);
        User groupMate = persistUser(unique("mate"), Role.USER);
        persistGroup(target, groupMate);

        report(stranger, "/api/users/" + target.getId() + "/reports").andExpect(status().isNotFound());
        report(target, "/api/users/" + target.getId() + "/reports").andExpect(status().isConflict());
        report(groupMate, "/api/users/" + target.getId() + "/reports").andExpect(status().isCreated());

        persistPlaylist(target, true);
        report(stranger, "/api/users/" + target.getId() + "/reports").andExpect(status().isCreated());
    }

    @Test
    void chatReportIsOpenToOtherGroupMembersOnly() throws Exception {
        User sender = persistUser(unique("sender"), Role.USER);
        User listener = persistUser(unique("listener"), Role.USER);
        User outsider = persistUser(unique("outsider"), Role.USER);
        ChatMessage message = persistMessage(persistGroup(sender, listener), sender);
        String path = chatReportPath(message);

        report(outsider, path).andExpect(status().isNotFound());
        report(sender, path).andExpect(status().isConflict());
        report(listener, path).andExpect(status().isCreated());
    }

    @Test
    void reportCreationIsRateLimited() throws Exception {
        User viewer = persistUser(unique("flooder"), Role.USER);
        for (int attempt = 0; attempt < REPORTS_ALLOWED_PER_MINUTE; attempt++) {
            report(viewer, "/api/playlists/" + MISSING_ID + "/reports").andExpect(status().isNotFound());
        }
        report(viewer, "/api/playlists/" + MISSING_ID + "/reports")
                .andExpect(status().is(HttpStatus.TOO_MANY_REQUESTS.value()));
    }

    @Test
    void queueIsAdminOnlyAndCarriesNoReporterIdentity() throws Exception {
        User owner = persistUser(unique("owner"), Role.USER);
        User reporter = persistUser(unique("secretreporter"), Role.USER);
        Playlist playlist = persistPlaylist(owner, true);
        report(reporter, "/api/playlists/" + playlist.getId() + "/reports").andExpect(status().isCreated());

        mockMvc.perform(get("/api/admin/content-reports/queue").with(authentication(authFor(owner))))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/admin/content-reports/queue").with(authentication(authFor(persistAdmin()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].targetType").value(ContentReportTargetType.PLAYLIST.name()))
                .andExpect(jsonPath("$[0].ownerUsername").value(owner.getUsername()))
                .andExpect(jsonPath("$[0].reports[0].message").value("This is abusive"))
                .andExpect(content().string(not(containsString(reporter.getUsername()))))
                .andExpect(content().string(not(containsString("reporter"))));
    }

    @Test
    void hidingAPlaylistRemovesItFromExploreRefusesSavesAndIsAudited() throws Exception {
        User owner = persistUser(unique("owner"), Role.USER);
        User viewer = persistUser(unique("viewer"), Role.USER);
        User admin = persistAdmin();
        Playlist playlist = persistPlaylist(owner, true);
        report(viewer, "/api/playlists/" + playlist.getId() + "/reports").andExpect(status().isCreated());

        adminPost(admin, "/api/admin/content-reports/playlists/" + playlist.getId() + "/hide")
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/playlists/public").param("search", playlist.getName())
                        .with(authentication(authFor(viewer))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(0));
        mockMvc.perform(post("/api/playlists/" + playlist.getId() + "/save").with(csrf())
                        .with(authentication(authFor(viewer))))
                .andExpect(status().isConflict());
        assertThat(contentReportRepository.findByStatusOrderByCreatedAtAscIdAsc(ContentReportStatus.UPHELD)).hasSize(1);
        assertThat(adminAuditLogRepository.findAll()).extracting(entry -> entry.getAction())
                .containsExactly(AdminAuditAction.PLAYLIST_HIDE);
    }

    @Test
    void deletingAReportedMessageRemovesItAndIsAudited() throws Exception {
        User sender = persistUser(unique("sender"), Role.USER);
        User listener = persistUser(unique("listener"), Role.USER);
        User admin = persistAdmin();
        ChatMessage message = persistMessage(persistGroup(sender, listener), sender);
        String deletePath = "/api/admin/content-reports/chat-messages/" + message.getId() + "/delete";

        adminPost(admin, deletePath).andExpect(status().isConflict());
        report(listener, chatReportPath(message)).andExpect(status().isCreated());
        adminPost(listener, deletePath).andExpect(status().isForbidden());
        adminPost(admin, deletePath).andExpect(status().isNoContent());

        assertThat(chatMessageRepository.findById(message.getId())).isEmpty();
        assertThat(adminAuditLogRepository.findAll()).extracting(entry -> entry.getAction())
                .containsExactly(AdminAuditAction.CHAT_MESSAGE_DELETE);
    }

    @Test
    void resolveAndDismissCloseReportsAndAreAudited() throws Exception {
        User target = persistUser(unique("target"), Role.USER);
        User groupMate = persistUser(unique("mate"), Role.USER);
        User admin = persistAdmin();
        persistGroup(target, groupMate);
        String userPath = "/api/users/" + target.getId() + "/reports";
        String adminPath = "/api/admin/content-reports/USER/" + target.getId();

        report(groupMate, userPath).andExpect(status().isCreated());
        adminPost(admin, adminPath + "/resolve").andExpect(status().isNoContent());
        report(groupMate, userPath).andExpect(status().isCreated());
        adminPost(admin, adminPath + "/dismiss").andExpect(status().isNoContent());
        adminPost(admin, adminPath + "/dismiss").andExpect(status().isConflict());

        assertThat(adminAuditLogRepository.findAll()).extracting(entry -> entry.getAction())
                .containsExactlyInAnyOrder(
                        AdminAuditAction.CONTENT_REPORT_RESOLVE, AdminAuditAction.CONTENT_REPORT_DISMISS);
    }

    @Test
    void reportsAboutADeletedAccountGoWithTheAccount() throws Exception {
        User target = persistUser(unique("leaving"), Role.USER);
        User viewer = persistUser(unique("viewer"), Role.USER);
        Playlist playlist = persistPlaylist(target, true);
        report(viewer, "/api/users/" + target.getId() + "/reports").andExpect(status().isCreated());

        playlistRepository.delete(playlist);
        userRepository.delete(target);

        assertThat(contentReportRepository.findAll()).isEmpty();
    }

    private ResultActions report(User user, String path) throws Exception {
        return mockMvc.perform(post(path).with(csrf()).with(authentication(authFor(user)))
                .contentType(MediaType.APPLICATION_JSON).content(REPORT_BODY));
    }

    private ResultActions adminPost(User user, String path) throws Exception {
        return mockMvc.perform(post(path).with(csrf()).with(authentication(authFor(user))));
    }

    private static String chatReportPath(ChatMessage message) {
        return "/api/groups/" + message.getGroup().getId() + "/chat/messages/" + message.getId() + "/reports";
    }

    private static String unique(String prefix) {
        return prefix + UUID.randomUUID().toString().substring(0, 8);
    }

    private User persistAdmin() {
        User admin = persistUser(unique("admin"), Role.ADMIN);
        admin.setTwoFactorEnabled(true);
        return userRepository.save(admin);
    }

    private Playlist persistPlaylist(User owner, boolean isPublic) {
        Playlist playlist = new Playlist();
        playlist.setName(unique("playlist"));
        playlist.setColor("123456");
        playlist.setInviteCode(unique("code"));
        playlist.setPublic(isPublic);
        playlist.setOwner(owner);
        PlaylistMembership membership = new PlaylistMembership();
        membership.setUser(owner);
        membership.setDisplayName(owner.getUsername());
        membership.setCanRead(true);
        membership.setCanWrite(true);
        membership.setCanDelete(true);
        membership.setJoinedAt(Instant.now());
        playlist.addMembership(membership);
        return playlistRepository.save(playlist);
    }

    private Group persistGroup(User admin, User other) {
        Group group = new Group();
        group.setInviteCode(unique("invite"));
        group.setJoinCode(UUID.randomUUID().toString().substring(0, 4));
        group.setStatus(GroupStatus.OPEN);
        group.setDjMode(DjMode.ROTATING);
        group.setWinConditionCardCount(10);
        group.setCreatedAt(Instant.now());
        group.addMember(member(admin, true));
        group.addMember(member(other, false));
        return groupRepository.save(group);
    }

    private static Member member(User user, boolean isAdmin) {
        Member member = new Member();
        member.setUser(user);
        member.setDisplayName(user.getUsername());
        member.setAdmin(isAdmin);
        member.setJoinedAt(Instant.now());
        return member;
    }

    private ChatMessage persistMessage(Group group, User sender) {
        ChatMessage message = new ChatMessage();
        message.setGroup(group);
        message.setSender(sender);
        message.setContent("rude words");
        message.setCreatedAt(Instant.now());
        return chatMessageRepository.save(message);
    }

    private User persistUser(String username, Role role) {
        User user = new User();
        user.setUsername(username);
        user.setEmail(username + "@example.com");
        user.setPassword("securePassword123!");
        user.setRole(role);
        user.setEmailVerified(true);
        user.setCreatedAt(Instant.now());
        return userRepository.save(user);
    }

    private Authentication authFor(User user) {
        UserPrincipal principal = new UserPrincipal(user);
        return new UsernamePasswordAuthenticationToken(
                principal, null, principal.getAuthorities());
    }
}
