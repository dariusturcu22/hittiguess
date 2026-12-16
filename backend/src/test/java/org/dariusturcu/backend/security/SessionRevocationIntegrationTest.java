package org.dariusturcu.backend.security;

import org.dariusturcu.backend.model.PasswordResetToken;
import org.dariusturcu.backend.model.user.AuthProvider;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.ratelimit.RateLimitTestSupport;
import org.dariusturcu.backend.ratelimit.RateLimitingFilter;
import org.dariusturcu.backend.repository.PasswordResetTokenRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.util.TokenHasher;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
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
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;

/** Signs in over HTTP with a path-aware cookie store, then ends the session while a socket is open. */
@Testcontainers
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class SessionRevocationIntegrationTest {

    private static final String PASSWORD = "password123";
    private static final String FRONTEND_URL = "http://localhost:3000";
    private static final String SIGNING_SECRET = "revocation-test-signing-secret-of-sufficient-length";
    private static final long CLOSE_TIMEOUT_SECONDS = 10;
    private static final int POLICY_VIOLATION_STATUS = 1008;
    private static final int OK = 200;
    private static final int UNAUTHORIZED = 401;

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
        registry.add("ai.service.internal-api-key", () -> "revocation-test-internal-api-key");
        registry.add("spring.security.oauth2.client.registration.google.client-id", () -> "revocation-test-client");
        registry.add("spring.security.oauth2.client.registration.google.client-secret", () -> "revocation-test-secret");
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
    private UserRepository userRepository;
    @Autowired
    private PasswordResetTokenRepository passwordResetTokenRepository;
    @Autowired
    private PasswordEncoder passwordEncoder;
    @Autowired
    private RateLimitingFilter rateLimitingFilter;

    @BeforeEach
    void resetRateLimits() {
        RateLimitTestSupport.reset(rateLimitingFilter);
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

    private User persistUser() {
        User user = new User();
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        user.setUsername("revoked-" + suffix);
        user.setEmail("revoked-" + suffix + "@example.test");
        user.setPassword(passwordEncoder.encode(PASSWORD));
        user.setAuthProvider(AuthProvider.LOCAL);
        user.setRole(Role.USER);
        user.setEmailVerified(true);
        return userRepository.save(user);
    }

    @Test
    void logoutClosesOpenSocketsAndEndsAccessTokensWhileOtherDevicesCanRenew() throws Exception {
        User user = persistUser();
        Device phone = new Device();
        Device laptop = new Device();
        phone.logIn(user);
        laptop.logIn(user);
        laptop.openSocket();

        assertThat(phone.send("POST", "/auth/logout", null)).isEqualTo(OK);

        assertThat(laptop.awaitSocketClose()).isEqualTo(POLICY_VIOLATION_STATUS);
        assertThat(laptop.send("GET", "/api/users/me", null)).isEqualTo(UNAUTHORIZED);
        assertThat(laptop.send("POST", "/auth/refresh", null)).isEqualTo(OK);
        assertThat(laptop.send("GET", "/api/users/me", null)).isEqualTo(OK);
        assertThat(phone.send("POST", "/auth/refresh", null)).isEqualTo(UNAUTHORIZED);
    }

    @Test
    void aPasswordResetClosesOpenSocketsAndEndsAccessTokens() throws Exception {
        User user = persistUser();
        Device device = new Device();
        device.logIn(user);
        device.openSocket();
        String rawToken = UUID.randomUUID().toString();
        PasswordResetToken resetToken = new PasswordResetToken();
        resetToken.setToken(TokenHasher.hash(rawToken));
        resetToken.setUser(user);
        resetToken.setExpiresAt(Instant.now().plus(Duration.ofMinutes(5)));
        passwordResetTokenRepository.save(resetToken);

        String body = "{\"token\":\"%s\",\"newPassword\":\"another-password123\"}".formatted(rawToken);
        assertThat(new Device().send("POST", "/auth/password-reset/confirm", body)).isEqualTo(OK);

        assertThat(device.awaitSocketClose()).isEqualTo(POLICY_VIOLATION_STATUS);
        assertThat(device.send("GET", "/api/users/me", null)).isEqualTo(UNAUTHORIZED);
    }

    @Test
    void accountDeletionClosesOpenSockets() throws Exception {
        User user = persistUser();
        Device device = new Device();
        device.logIn(user);
        device.openSocket();

        assertThat(device.send("DELETE", "/api/users/me", null)).isLessThan(300);

        assertThat(device.awaitSocketClose()).isEqualTo(POLICY_VIOLATION_STATUS);
    }
}
