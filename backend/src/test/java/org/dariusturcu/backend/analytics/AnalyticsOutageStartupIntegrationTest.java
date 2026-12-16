package org.dariusturcu.backend.analytics;

import org.dariusturcu.backend.controller.PublicHealthController;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.ServerSocket;
import java.time.Duration;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatNoException;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.awaitility.Awaitility.await;

/** Boots the full application while nothing listens at the analytics address, then brings that database up. */
@Testcontainers
@SpringBootTest
class AnalyticsOutageStartupIntegrationTest {

    private static final String TRANSACTIONAL_DATABASE_IMAGE = "pgvector/pgvector:pg18";
    private static final String ANALYTICS_DATABASE_IMAGE = "postgres:18";
    private static final int POSTGRES_PORT = 5432;
    private static final int ANY_FREE_PORT = 0;
    private static final Duration RECOVERY_TIMEOUT = Duration.ofSeconds(30);
    private static final long RECORDED_USER_ID = 1L;
    private static final String FRONTEND_URL = "http://localhost:3000";

    private static final int ANALYTICS_HOST_PORT = reservePort();

    @Container
    static final PostgreSQLContainer<?> transactionalDatabase = new PostgreSQLContainer<>(TRANSACTIONAL_DATABASE_IMAGE);

    // Started by the test itself, after the application context is already up.
    static final PostgreSQLContainer<?> analyticsDatabase = new PostgreSQLContainer<>(ANALYTICS_DATABASE_IMAGE);

    @DynamicPropertySource
    static void registerContextProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", transactionalDatabase::getJdbcUrl);
        registry.add("spring.datasource.username", transactionalDatabase::getUsername);
        registry.add("spring.datasource.password", transactionalDatabase::getPassword);
        registry.add("spring.flyway.enabled", () -> false);
        registry.add("analytics.datasource.url", () -> "jdbc:postgresql://localhost:" + ANALYTICS_HOST_PORT
                + "/" + analyticsDatabase.getDatabaseName());
        registry.add("analytics.datasource.username", analyticsDatabase::getUsername);
        registry.add("analytics.datasource.password", analyticsDatabase::getPassword);
        registry.add("analytics.migration.retry-interval", () -> "500ms");
        registry.add("jwt.secret", () -> "analytics-outage-test-signing-secret-of-sufficient-length");
        registry.add("ai.service.internal-api-key", () -> "analytics-outage-test-internal-api-key");
        registry.add("spring.security.oauth2.client.registration.google.client-id", () -> "analytics-outage-test-client-id");
        registry.add("spring.security.oauth2.client.registration.google.client-secret", () -> "analytics-outage-test-client-secret");
        registry.add("app.oauth2.redirect-uri", () -> FRONTEND_URL + "/oauth2/redirect");
        registry.add("frontend.url", () -> FRONTEND_URL);
    }

    @BeforeAll
    static void migrateTransactionalSchema() {
        Flyway.configure()
                .dataSource(transactionalDatabase.getJdbcUrl(), transactionalDatabase.getUsername(),
                        transactionalDatabase.getPassword())
                .load()
                .migrate();
    }

    @AfterAll
    static void stopAnalyticsDatabase() {
        analyticsDatabase.stop();
    }

    @Autowired
    private AnalyticsEventRecorder analyticsEventRecorder;

    @Autowired
    @Qualifier("analyticsJdbcTemplate")
    private JdbcTemplate analyticsJdbcTemplate;

    @Autowired
    private PublicHealthController publicHealthController;

    @Test
    void startsWithoutTheAnalyticsDatabaseAndMigratesItOnceItReturns() {
        assertThat(publicHealthController.health().getStatusCode().is2xxSuccessful()).isTrue();
        assertThatThrownBy(this::recordLogin).isInstanceOf(RuntimeException.class);

        analyticsDatabase.setPortBindings(List.of(ANALYTICS_HOST_PORT + ":" + POSTGRES_PORT));
        analyticsDatabase.start();

        await().atMost(RECOVERY_TIMEOUT)
                .untilAsserted(() -> assertThatNoException().isThrownBy(this::recordLogin));
        assertThat(analyticsJdbcTemplate.queryForObject("SELECT count(*) FROM analytics_events", Integer.class))
                .isEqualTo(1);
    }

    private void recordLogin() {
        analyticsEventRecorder.recordEvent(AnalyticsEventType.LOGIN, new LoginEventPayload(RECORDED_USER_ID));
    }

    private static int reservePort() {
        try (ServerSocket socket = new ServerSocket(ANY_FREE_PORT)) {
            return socket.getLocalPort();
        } catch (IOException failure) {
            throw new UncheckedIOException(failure);
        }
    }
}
