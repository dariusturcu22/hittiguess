package org.dariusturcu.backend.migration;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import static org.assertj.core.api.Assertions.assertThat;

/** Verifies the patient year backfill matches history rows to runs by video, origin and time. */
@Testcontainers
class PipelinePatientYearMigrationTest {

    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("pgvector/pgvector:pg18");

    private static final String VERSION_BEFORE_PATIENT_YEAR = "65";
    private static final int PATIENT_YEAR = 1987;

    private static JdbcTemplate jdbcTemplate;

    @BeforeAll
    static void migrateAroundExistingHistory() {
        Flyway.configure()
                .dataSource(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword())
                .target(VERSION_BEFORE_PATIENT_YEAR)
                .load()
                .migrate();
        jdbcTemplate = new JdbcTemplate(
                new DriverManagerDataSource(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword()));

        jdbcTemplate.update("""
                INSERT INTO pipeline_runs (youtube_id, lane, status, origin, created_at, finished_at) VALUES
                    ('rechecked', 'USER_IMPORT', 'DONE', 'FAST_TIER_RECHECK',
                        TIMESTAMPTZ '2026-10-10 06:00:00+00', TIMESTAMPTZ '2026-10-10 07:00:00+00'),
                    ('later', 'USER_IMPORT', 'DONE', 'FAST_TIER_RECHECK',
                        TIMESTAMPTZ '2026-10-12 06:00:00+00', TIMESTAMPTZ '2026-10-12 07:00:00+00')
                """);
        jdbcTemplate.update("""
                INSERT INTO pending_imports (youtube_id, status, origin, enqueued_at, patient_year) VALUES
                    ('rechecked', 'DONE', 'FAST_TIER_RECHECK', TIMESTAMP '2026-10-10 06:00:01', ?),
                    ('later', 'DONE', 'FAST_TIER_RECHECK', TIMESTAMP '2026-10-10 06:00:01', ?)
                """, PATIENT_YEAR, PATIENT_YEAR);

        Flyway.configure()
                .dataSource(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword())
                .load()
                .migrate();
    }

    private static Integer patientYearOf(String youtubeId) {
        return jdbcTemplate.queryForObject("SELECT patient_year FROM pipeline_runs WHERE youtube_id = ?",
                Integer.class, youtubeId);
    }

    @Test
    void aRunTakesThePatientYearOfTheHistoryRowWrittenWhileItWasOpen() {
        assertThat(patientYearOf("rechecked")).isEqualTo(PATIENT_YEAR);
    }

    @Test
    void aHistoryRowOutsideTheRunsTimeIsNotCopied() {
        assertThat(patientYearOf("later")).isNull();
    }
}
