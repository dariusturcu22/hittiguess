package org.dariusturcu.backend.analytics;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.jdbc.autoconfigure.DataSourceProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.DependsOn;
import org.springframework.jdbc.core.JdbcTemplate;

import javax.sql.DataSource;

// Separate datasource and schema migration for the append-heavy analytics database.
@Configuration
public class AnalyticsDataSourceConfig {

    @Bean(defaultCandidate = false)
    @ConfigurationProperties("analytics.datasource")
    public DataSourceProperties analyticsDataSourceProperties() {
        return new DataSourceProperties();
    }

    @Bean(defaultCandidate = false)
    public DataSource analyticsDataSource(
            @Qualifier("analyticsDataSourceProperties") DataSourceProperties analyticsDataSourceProperties
    ) {
        return analyticsDataSourceProperties.initializeDataSourceBuilder().build();
    }

    @Bean
    public AnalyticsSchemaMigrator analyticsSchemaMigrator(
            @Qualifier("analyticsDataSource") DataSource analyticsDataSource
    ) {
        AnalyticsSchemaMigrator migrator = new AnalyticsSchemaMigrator(analyticsDataSource);
        migrator.migrateAtStartup();
        return migrator;
    }

    @Bean
    @DependsOn("analyticsSchemaMigrator")
    public JdbcTemplate analyticsJdbcTemplate(@Qualifier("analyticsDataSource") DataSource analyticsDataSource) {
        return new JdbcTemplate(analyticsDataSource);
    }
}
