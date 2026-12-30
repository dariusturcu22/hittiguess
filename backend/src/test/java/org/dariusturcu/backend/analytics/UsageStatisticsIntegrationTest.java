package org.dariusturcu.backend.analytics;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

@Testcontainers
class UsageStatisticsIntegrationTest {

    private static final Instant NOW = Instant.parse("2026-12-31T21:30:00Z");
    private static final ZoneId BUCHAREST = ZoneId.of("Europe/Bucharest");
    private static final LocalDate TODAY = LocalDate.of(2026, 12, 31);
    private static final String NO_DETAILS = "{}";

    @Container
    static final PostgreSQLContainer<?> database = new PostgreSQLContainer<>("postgres:18");
    private static JdbcTemplate analytics;

    private final UsageStatisticsService statistics = new UsageStatisticsService(analytics, Clock.fixed(NOW, ZoneOffset.UTC));

    @BeforeAll
    static void migrate() {
        var source = new DriverManagerDataSource(database.getJdbcUrl(), database.getUsername(), database.getPassword());
        Flyway.configure().dataSource(source).locations("classpath:db/analytics-migration").load().migrate();
        analytics = new JdbcTemplate(source);
    }

    @BeforeEach
    void clear() {
        analytics.update("DELETE FROM analytics_events");
    }

    @Test
    void eachKindIsCountedAndAnInterruptedGameIsNotFinished() {
        store(AnalyticsEventType.GAME_SESSION_STARTED, "2026-12-31T18:00:00Z", NO_DETAILS);
        store(AnalyticsEventType.GAME_SESSION_STARTED, "2026-12-31T19:00:00Z", NO_DETAILS);
        store(AnalyticsEventType.GAME_SESSION_ENDED, "2026-12-31T19:30:00Z", "{\"interrupted\": false}");
        store(AnalyticsEventType.GAME_SESSION_ENDED, "2026-12-31T19:40:00Z", "{\"interrupted\": true}");
        store(AnalyticsEventType.LOGIN, "2026-12-31T17:00:00Z", NO_DETAILS);
        store(AnalyticsEventType.FAILED_LOGIN_ATTEMPT, "2026-12-31T17:00:00Z", NO_DETAILS);
        store(AnalyticsEventType.PLAYLIST_CREATED, "2026-12-31T17:00:00Z", NO_DETAILS);

        assertThat(statistics.recentDays(BUCHAREST).getLast()).isEqualTo(new UsageDay(TODAY, 2, 1, 1, 1, 1));
    }

    @Test
    void daysFollowTheTimeZoneAndEmptyDaysAreZero() {
        store(AnalyticsEventType.LOGIN, "2026-12-30T22:30:00Z", NO_DETAILS);
        store(AnalyticsEventType.LOGIN, "2026-11-30T12:00:00Z", NO_DETAILS);

        List<UsageDay> days = statistics.recentDays(BUCHAREST);

        assertThat(days).hasSize(UsageStatisticsService.DAY_COUNT);
        assertThat(days.getFirst().date()).isEqualTo(LocalDate.of(2026, 12, 2));
        assertThat(days.getLast().signIns()).isEqualTo(1);
        assertThat(days.stream().mapToLong(UsageDay::signIns).sum()).isEqualTo(1);
        assertThat(statistics.recentDays(ZoneId.of("UTC")).getLast().signIns()).isZero();
    }

    private void store(AnalyticsEventType type, String occurredAt, String details) {
        analytics.update("INSERT INTO analytics_events (event_type, occurred_at, payload) VALUES (?, ?, CAST(? AS jsonb))",
                type.name(), Timestamp.from(Instant.parse(occurredAt)), details);
    }
}
