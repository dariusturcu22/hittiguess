package org.dariusturcu.backend.analytics;

import lombok.extern.slf4j.Slf4j;
import org.flywaydb.core.Flyway;
import org.springframework.scheduling.annotation.Scheduled;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.SQLException;

// Migrates the analytics schema without making core depend on that database. An unreachable
// database defers the migration to a scheduled retry. A failing migration on a reachable
// database still stops startup.
@Slf4j
public class AnalyticsSchemaMigrator {

    private static final String MIGRATION_LOCATION = "classpath:db/analytics-migration";

    private final DataSource dataSource;
    private volatile boolean isMigrated;

    AnalyticsSchemaMigrator(DataSource dataSource) {
        this.dataSource = dataSource;
    }

    void migrateAtStartup() {
        if (isReachable()) {
            migrate();
        }
    }

    @Scheduled(
            initialDelayString = "${analytics.migration.retry-interval:1m}",
            fixedDelayString = "${analytics.migration.retry-interval:1m}")
    public void retryPendingMigration() {
        if (isMigrated || !isReachable()) {
            return;
        }
        try {
            migrate();
        } catch (RuntimeException failure) {
            log.warn("Analytics migration postponed", failure);
        }
    }

    private void migrate() {
        Flyway.configure()
                .dataSource(dataSource)
                .locations(MIGRATION_LOCATION)
                .load()
                .migrate();
        isMigrated = true;
    }

    private boolean isReachable() {
        try (Connection connection = dataSource.getConnection()) {
            return true;
        } catch (SQLException | RuntimeException failure) {
            // The pool reports a failed first connection as a runtime exception.
            log.warn("Analytics database unreachable, schema migration deferred", failure);
            return false;
        }
    }
}
