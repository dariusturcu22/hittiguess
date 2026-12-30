package org.dariusturcu.backend.analytics;

import org.dariusturcu.backend.repository.SongRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.persistence.autoconfigure.EntityScan;
import org.springframework.boot.security.oauth2.client.autoconfigure.OAuth2ClientAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.task.SyncTaskExecutor;
import org.springframework.core.task.TaskExecutor;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import static org.assertj.core.api.Assertions.assertThat;

/** Boots AnalyticsDataSourceConfig with primary JPA repositories to verify both Flyway beans run cleanly. */
@Testcontainers
@SpringBootTest(classes = AnalyticsDataSourceConfigStartupTest.AnalyticsTestConfig.class)
class AnalyticsDataSourceConfigStartupTest {

    @Configuration
    @EnableAutoConfiguration(exclude = OAuth2ClientAutoConfiguration.class)
    @ComponentScan(basePackageClasses = AnalyticsDataSourceConfig.class)
    @EntityScan("org.dariusturcu.backend.model")
    @EnableJpaRepositories(basePackageClasses = SongRepository.class)
    static class AnalyticsTestConfig {

        @Bean
        TaskExecutor usageEventExecutor() {
            return new SyncTaskExecutor();
        }
    }

    @Container
    static final PostgreSQLContainer<?> transactionalDatabase = new PostgreSQLContainer<>("pgvector/pgvector:pg18");

    @Container
    static final PostgreSQLContainer<?> analyticsDatabase = new PostgreSQLContainer<>("postgres:18");

    @DynamicPropertySource
    static void configureDataSources(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", transactionalDatabase::getJdbcUrl);
        registry.add("spring.datasource.username", transactionalDatabase::getUsername);
        registry.add("spring.datasource.password", transactionalDatabase::getPassword);
        registry.add("analytics.datasource.url", analyticsDatabase::getJdbcUrl);
        registry.add("analytics.datasource.username", analyticsDatabase::getUsername);
        registry.add("analytics.datasource.password", analyticsDatabase::getPassword);
    }

    @Autowired
    @Qualifier("analyticsJdbcTemplate")
    private JdbcTemplate analyticsJdbcTemplate;

    @Autowired
    private AnalyticsEventRecorder analyticsEventRecorder;

    @Autowired
    private SongRepository songRepository;

    @Test
    void springWiresTheAnalyticsStoreAndRunsItsOwnFlywayMigration() {
        analyticsEventRecorder.recordEvent(AnalyticsEventType.LOGIN, new LoginEventPayload(1L));

        Integer analyticsEventCount = analyticsJdbcTemplate.queryForObject(
                "SELECT count(*) FROM analytics_events", Integer.class);
        assertThat(analyticsEventCount).isEqualTo(1);
    }

    @Test
    void thePrimaryDatasourceStillRunsItsOwnFlywayMigrationAlongsideTheAnalyticsOne() {
        // Context startup proves the analytics Flyway bean did not suppress Spring Boot's primary Flyway bean.
        assertThat(songRepository.findAll()).isEmpty();
    }
}
