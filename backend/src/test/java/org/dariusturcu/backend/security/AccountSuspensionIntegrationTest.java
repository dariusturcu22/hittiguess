package org.dariusturcu.backend.security;

import org.dariusturcu.backend.model.EmailVerificationToken;
import org.dariusturcu.backend.model.admin.AdminAuditAction;
import org.dariusturcu.backend.model.group.DjMode;
import org.dariusturcu.backend.model.group.Group;
import org.dariusturcu.backend.model.group.GroupStatus;
import org.dariusturcu.backend.model.group.Member;
import org.dariusturcu.backend.model.group.PlayMode;
import org.dariusturcu.backend.model.moderation.ContentReport;
import org.dariusturcu.backend.model.moderation.ContentReportStatus;
import org.dariusturcu.backend.model.moderation.ContentReportTargetType;
import org.dariusturcu.backend.model.user.AuthProvider;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.ratelimit.RateLimitTestSupport;
import org.dariusturcu.backend.ratelimit.RateLimitingFilter;
import org.dariusturcu.backend.repository.AdminAuditLogRepository;
import org.dariusturcu.backend.repository.ContentReportRepository;
import org.dariusturcu.backend.repository.EmailVerificationTokenRepository;
import org.dariusturcu.backend.repository.GroupRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.util.TokenHasher;
import org.dariusturcu.backend.service.AccountRetentionService;
import org.dariusturcu.backend.service.ChatService;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.io.IOException;
import java.net.CookieManager;
import java.net.HttpCookie;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.WebSocket;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Suspends an account signed in over real HTTP, with an open socket, and mutes chat, through the
 * admin routes.
 */
@Testcontainers
@AutoConfigureMockMvc
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class AccountSuspensionIntegrationTest {

    private static final String PASSWORD = "password123";
    private static final String FRONTEND_URL = "http://localhost:3000";
    private static final String SIGNING_SECRET = "suspension-test-signing-secret-of-sufficient-length";
    private static final long CLOSE_TIMEOUT_SECONDS = 10;
    private static final int POLICY_VIOLATION_STATUS = 1008;
    private static final int OK = 200;
    private static final int UNAUTHORIZED = 401;
    private static final int FORBIDDEN = 403;
    private static final int NOT_FOUND = 404;
    private static final int PAST_RETENTION_DAYS = 30;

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
        registry.add("jwt.secret", () -> SIGNING_SECRET);
        registry.add("ai.service.internal-api-key", () -> "suspension-test-internal-api-key");
        registry.add("spring.security.oauth2.client.registration.google.client-id", () -> "suspension-test-client");
        registry.add("spring.security.oauth2.client.registration.google.client-secret", () -> "suspension-test-secret");
        registry.add("app.oauth2.redirect-uri", () -> FRONTEND_URL + "/oauth2/redirect");
        registry.add("frontend.url", () -> FRONTEND_URL);
        registry.add("frontend.allowed-origins", () -> FRONTEND_URL);
        registry.add("management.server.port", () -> 0);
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

    @LocalServerPort
    private int serverPort;

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private GroupRepository groupRepository;
    @Autowired
    private ContentReportRepository contentReportRepository;
    @Autowired
    private AdminAuditLogRepository adminAuditLogRepository;
    @Autowired
    private EmailVerificationTokenRepository emailVerificationTokenRepository;
    @Autowired
    private AccountRetentionService accountRetentionService;
    @Autowired
    private ChatService chatService;
    @Autowired
    private PasswordEncoder passwordEncoder;
    @Autowired
    private RateLimitingFilter rateLimitingFilter;

    @BeforeEach
    void resetState() {
        RateLimitTestSupport.reset(rateLimitingFilter);
        contentReportRepository.deleteAll();
        adminAuditLogRepository.deleteAll();
    }

    private final class Device {
        private final CookieManager cookies = new CookieManager();
        private final HttpClient client = HttpClient.newBuilder().cookieHandler(cookies).build();
        private final CompletableFuture<Integer> socketCloseStatus = new CompletableFuture<>();

        int send(String method, String path, String body) throws IOException, InterruptedException {
            HttpRequest.Builder request = HttpRequest.newBuilder(uri("http", path))
                    .header("Content-Type", "application/json")
                    .method(method, body == null
                            ? HttpRequest.BodyPublishers.noBody()
                            : HttpRequest.BodyPublishers.ofString(body));
            if (!"GET".equals(method)) {
                cookieValue("XSRF-TOKEN").ifPresent(token -> request.header("X-XSRF-TOKEN", token));
            }
            return client.send(request.build(), HttpResponse.BodyHandlers.discarding()).statusCode();
        }

        private java.util.Optional<String> cookieValue(String name) {
            return cookies.getCookieStore().getCookies().stream()
                    .filter(cookie -> name.equals(cookie.getName()))
                    .map(HttpCookie::getValue)
                    .findFirst();
        }

        void logIn(User user) throws Exception {
            String body = "{\"email\":\"%s\",\"password\":\"%s\"}".formatted(user.getEmail(), PASSWORD);
            assertThat(send("POST", "/auth/login", body)).isEqualTo(OK);
            assertThat(send("GET", "/api/users/me", null)).isEqualTo(OK);
        }

        void openSocket() throws Exception {
            client.newWebSocketBuilder()
                    .header("Origin", FRONTEND_URL)
                    .buildAsync(uri("ws", "/ws"), new WebSocket.Listener() {
                        @Override
                        public CompletionStage<?> onClose(WebSocket webSocket, int statusCode, String reason) {
                            socketCloseStatus.complete(statusCode);
                            return null;
                        }
                    })
                    .get(CLOSE_TIMEOUT_SECONDS, TimeUnit.SECONDS);
        }

        int awaitSocketClose() throws Exception {
            return socketCloseStatus.get(CLOSE_TIMEOUT_SECONDS, TimeUnit.SECONDS);
        }
    }

    private URI uri(String scheme, String path) {
        return URI.create(scheme + "://127.0.0.1:" + serverPort + path);
    }

    @Test
    void suspensionEndsEverySessionAndBlocksEverySignInUntilLifted() throws Exception {
        User user = persistUser(Role.USER);
        User admin = persistAdmin();
        Device phone = new Device();
        phone.logIn(user);
        phone.openSocket();

        suspend(admin, user).andExpect(status().isNoContent());

        assertThat(phone.awaitSocketClose()).isEqualTo(POLICY_VIOLATION_STATUS);
        assertThat(phone.send("GET", "/api/users/me", null)).isEqualTo(UNAUTHORIZED);
        assertThat(phone.send("GET", "/api/groups/active", null)).isEqualTo(UNAUTHORIZED);
        assertThat(phone.send("POST", "/auth/refresh", null)).isEqualTo(UNAUTHORIZED);
        assertThatThrownBy(phone::openSocket).isInstanceOf(ExecutionException.class);
        assertThat(new Device().send("POST", "/auth/login", loginBody(user, PASSWORD))).isEqualTo(FORBIDDEN);
        assertThat(new Device().send("POST", "/auth/login", loginBody(user, "wrong-password123")))
                .isEqualTo(UNAUTHORIZED);

        unsuspend(admin, user).andExpect(status().isNoContent());

        assertThat(phone.send("GET", "/api/users/me", null)).isEqualTo(UNAUTHORIZED);
        assertThat(phone.send("POST", "/auth/refresh", null)).isEqualTo(UNAUTHORIZED);
        new Device().logIn(user);
        assertThat(adminAuditLogRepository.findAll()).extracting(entry -> entry.getAction())
                .containsExactlyInAnyOrder(AdminAuditAction.ACCOUNT_SUSPEND, AdminAuditAction.ACCOUNT_UNSUSPEND);
        assertThat(adminAuditLogRepository.findAll()).extracting(entry -> entry.getTargetId())
                .containsOnly(String.valueOf(user.getId()));
    }

    @Test
    void savingAnEntityLoadedBeforeTheSuspensionDoesNotLiftIt() throws Exception {
        User user = persistUser(Role.USER);

        suspend(persistAdmin(), user).andExpect(status().isNoContent());
        user.setUsername("renamed-" + user.getId());
        userRepository.save(user);

        assertThat(userRepository.findById(user.getId()).orElseThrow().isSuspended()).isTrue();
    }

    @Test
    void onlyAnAdminSuspendsAndNeverTheirOwnAccount() throws Exception {
        User admin = persistAdmin();
        User user = persistUser(Role.USER);

        suspend(user, admin).andExpect(status().isForbidden());
        unsuspend(user, admin).andExpect(status().isForbidden());
        suspend(persistUser(Role.ADMIN), user).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/admin/accounts/suspended").with(authentication(authFor(user))))
                .andExpect(status().isForbidden());
        suspend(admin, admin).andExpect(status().isConflict());
        unsuspend(admin, user).andExpect(status().isConflict());
        User otherAdmin = persistAdmin();
        suspend(admin, otherAdmin).andExpect(status().isConflict());
        assertThat(userRepository.findById(otherAdmin.getId()).orElseThrow().isSuspended()).isFalse();
        suspend(admin, user).andExpect(status().isNoContent());
        suspend(admin, user).andExpect(status().isConflict());
        mockMvc.perform(post("/api/admin/accounts/999999/suspend").with(csrf())
                        .with(authentication(authFor(admin))))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/admin/accounts/suspended").with(authentication(authFor(admin))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].userId").value(user.getId()))
                .andExpect(jsonPath("$[0].guest").value(false));
    }

    @Test
    void suspensionClosesTheReportsOnTheAccount() throws Exception {
        User user = persistUser(Role.USER);
        ContentReport report = new ContentReport();
        report.setTargetType(ContentReportTargetType.USER);
        report.setTargetId(user.getId());
        report.setTargetUserId(user.getId());
        report.setTargetLabel(user.getUsername());
        report.setMessage("abusive name");
        report.setStatus(ContentReportStatus.OPEN);
        report.setCreatedAt(Instant.now());
        contentReportRepository.save(report);
        User admin = persistAdmin();
        mockMvc.perform(get("/api/admin/content-reports/queue").with(authentication(authFor(admin))))
                .andExpect(jsonPath("$.items[0].accountId").value(user.getId()))
                .andExpect(jsonPath("$.items[0].accountSuspended").value(false));

        suspend(admin, user).andExpect(status().isNoContent());

        assertThat(contentReportRepository.findByStatusOrderByCreatedAtAscIdAsc(ContentReportStatus.UPHELD))
                .hasSize(1);
    }

    @Test
    void aSuspendedGuestCannotPlayOnOrRestore() throws Exception {
        Group group = new Group();
        group.setInviteCode(UUID.randomUUID().toString().substring(0, 8));
        group.setJoinCode("QZXW");
        group.setStatus(GroupStatus.OPEN);
        group.setPlayMode(PlayMode.ROOM);
        group.setDjMode(DjMode.ROTATING);
        group.setWinConditionCardCount(10);
        group.setCreatedAt(Instant.now());
        Member host = new Member();
        host.setUser(persistUser(Role.USER));
        host.setDisplayName("Host");
        host.setAdmin(true);
        host.setJoinedAt(Instant.now());
        group.addMember(host);
        groupRepository.save(group);
        Device device = new Device();
        HttpResponse<String> joined = device.client.send(
                HttpRequest.newBuilder(uri("http", "/api/guest/join"))
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString(
                                "{\"code\":\"QZXW\",\"name\":\"Visitor\",\"pictureId\":\"fox\"}"))
                        .build(),
                HttpResponse.BodyHandlers.ofString());
        assertThat(joined.statusCode()).isEqualTo(OK);
        String restoreBody = "{\"restoreToken\":\"%s\"}"
                .formatted(joined.body().split("\"restoreToken\":\"", 2)[1].split("\"", 2)[0]);
        assertThat(device.send("GET", "/api/users/me", null)).isEqualTo(OK);
        device.openSocket();
        User guest = userRepository.findAll().stream()
                .filter(candidate -> candidate.getAuthProvider() == AuthProvider.GUEST)
                .findFirst()
                .orElseThrow();

        suspend(persistAdmin(), guest).andExpect(status().isNoContent());

        assertThat(device.awaitSocketClose()).isEqualTo(POLICY_VIOLATION_STATUS);
        assertThat(device.send("GET", "/api/users/me", null)).isEqualTo(UNAUTHORIZED);
        assertThat(new Device().send("POST", "/api/guest/restore", restoreBody)).isEqualTo(NOT_FOUND);
    }

    @Test
    void aSuspendedAccountCannotChangeItsAddressOrBePurged() throws Exception {
        User user = persistUser(Role.USER);
        String rawToken = UUID.randomUUID().toString();
        EmailVerificationToken token = new EmailVerificationToken();
        token.setToken(TokenHasher.hash(rawToken));
        token.setUser(user);
        token.setPendingEmail("moved-" + user.getEmail());
        token.setExpiresAt(Instant.now().plus(Duration.ofMinutes(5)));
        emailVerificationTokenRepository.save(token);
        User unverified = persistUser(Role.USER);
        unverified.setEmailVerified(false);
        unverified.setCreatedAt(Instant.now().minus(PAST_RETENTION_DAYS, ChronoUnit.DAYS));
        userRepository.save(unverified);
        User admin = persistAdmin();
        suspend(admin, user).andExpect(status().isNoContent());
        suspend(admin, unverified).andExpect(status().isNoContent());

        assertThat(new Device().send("POST", "/auth/verify-email", "{\"token\":\"%s\"}".formatted(rawToken)))
                .isEqualTo(FORBIDDEN);
        accountRetentionService.purgeUnverifiedAccounts();

        assertThat(userRepository.findById(user.getId()).orElseThrow().getEmail()).isEqualTo(user.getEmail());
        assertThat(userRepository.findById(unverified.getId())).isPresent();
    }

    @Test
    void anAdminMuteStopsAnAccountSendingChatUntilLifted() throws Exception {
        User user = persistUser(Role.USER);
        User admin = persistAdmin();
        Group group = new Group();
        group.setInviteCode(UUID.randomUUID().toString().substring(0, 8));
        group.setJoinCode("MUTE");
        group.setStatus(GroupStatus.OPEN);
        group.setPlayMode(PlayMode.ROOM);
        group.setDjMode(DjMode.ROTATING);
        group.setWinConditionCardCount(10);
        group.setCreatedAt(Instant.now());
        Member member = new Member();
        member.setUser(user);
        member.setDisplayName("Muted");
        member.setJoinedAt(Instant.now());
        group.addMember(member);
        Long groupId = groupRepository.save(group).getId();
        Device device = new Device();
        device.logIn(user);

        adminPost(user, "/api/admin/accounts/" + admin.getId() + "/mute-chat").andExpect(status().isForbidden());
        adminPost(admin, "/api/admin/accounts/999999/mute-chat").andExpect(status().isNotFound());
        adminPost(admin, "/api/admin/accounts/" + user.getId() + "/mute-chat").andExpect(status().isNoContent());
        adminPost(admin, "/api/admin/accounts/" + user.getId() + "/mute-chat").andExpect(status().isConflict());

        assertThatThrownBy(() -> chatService.sendMessage(groupId, user.getId(), "hello"))
                .isInstanceOf(AccessDeniedException.class);
        mockMvc.perform(get("/api/users/me").with(authentication(authFor(user))))
                .andExpect(jsonPath("$.chatMuted").value(true));
        mockMvc.perform(get("/api/admin/accounts/chat-muted").with(authentication(authFor(user))))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/admin/accounts/chat-muted").with(authentication(authFor(admin))))
                .andExpect(jsonPath("$[0].userId").value(user.getId()));
        assertThat(device.send("GET", "/api/users/me", null)).isEqualTo(OK);

        adminPost(admin, "/api/admin/accounts/" + user.getId() + "/unmute-chat").andExpect(status().isNoContent());
        adminPost(admin, "/api/admin/accounts/" + user.getId() + "/unmute-chat").andExpect(status().isConflict());

        assertThat(chatService.sendMessage(groupId, user.getId(), "hello again").content())
                .isEqualTo("hello again");
        assertThat(adminAuditLogRepository.findAll()).extracting(entry -> entry.getAction())
                .containsExactlyInAnyOrder(AdminAuditAction.ACCOUNT_CHAT_MUTE, AdminAuditAction.ACCOUNT_CHAT_UNMUTE);
    }

    private ResultActions suspend(User actor, User target) throws Exception {
        return adminPost(actor, "/api/admin/accounts/" + target.getId() + "/suspend");
    }

    private ResultActions unsuspend(User actor, User target) throws Exception {
        return adminPost(actor, "/api/admin/accounts/" + target.getId() + "/unsuspend");
    }

    private ResultActions adminPost(User actor, String path) throws Exception {
        return mockMvc.perform(post(path).with(csrf()).with(authentication(authFor(actor))));
    }

    private static Authentication authFor(User user) {
        UserPrincipal principal = new UserPrincipal(user);
        return new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities());
    }

    private static String loginBody(User user, String password) {
        return "{\"email\":\"%s\",\"password\":\"%s\"}".formatted(user.getEmail(), password);
    }

    private User persistAdmin() {
        User admin = persistUser(Role.ADMIN);
        admin.setTwoFactorEnabled(true);
        return userRepository.save(admin);
    }

    private User persistUser(Role role) {
        User user = new User();
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        user.setUsername("suspend-" + suffix);
        user.setEmail("suspend-" + suffix + "@example.test");
        user.setPassword(passwordEncoder.encode(PASSWORD));
        user.setAuthProvider(AuthProvider.LOCAL);
        user.setRole(role);
        user.setEmailVerified(true);
        return userRepository.save(user);
    }
}
