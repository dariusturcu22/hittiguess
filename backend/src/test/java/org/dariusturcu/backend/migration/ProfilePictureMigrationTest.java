package org.dariusturcu.backend.migration;

import org.dariusturcu.backend.model.user.ReadyMadePictures;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.HashSet;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

/** Verifies that an existing account keeps the picture it shows and gets a ready-made one to return to. */
@Testcontainers
class ProfilePictureMigrationTest {

    private static final String VERSION_BEFORE = "86";
    private static final String VERSION_AFTER = "87";
    private static final int ACCOUNT_COUNT = 45;

    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("pgvector/pgvector:pg18");

    private static Connection connection;

    @BeforeAll
    static void insertAccountsBeforeTheMigration() throws SQLException {
        migrateTo(VERSION_BEFORE);
        connection = DriverManager.getConnection(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword());
        try (Statement statement = connection.createStatement()) {
            statement.execute("INSERT INTO users (username, image_url, avatar_image) VALUES "
                    + "('uploaded', 'https://example.test/google', '\\x01'), "
                    + "('google', 'https://example.test/google', NULL), "
                    + "('letter', NULL, NULL)");
            statement.execute("INSERT INTO users (username) SELECT 'account-' || number "
                    + "FROM generate_series(1, " + ACCOUNT_COUNT + ") AS number");
        }
        migrateTo(VERSION_AFTER);
    }

    @AfterAll
    static void closeConnection() throws SQLException {
        connection.close();
    }

    @Test
    void everyAccountKeepsThePictureItShows() throws SQLException {
        assertThat(sourceOf("uploaded")).isEqualTo("UPLOADED");
        assertThat(sourceOf("google")).isEqualTo("PROVIDER");
        assertThat(sourceOf("letter")).isEqualTo("READY_MADE");
    }

    @Test
    void existingAccountsShareTheWholeSetOfPictures() throws SQLException {
        Set<String> pictures = new HashSet<>();
        try (Statement statement = connection.createStatement();
             ResultSet resultSet = statement.executeQuery("SELECT ready_made_picture FROM users")) {
            while (resultSet.next()) {
                pictures.add(resultSet.getString("ready_made_picture"));
            }
        }
        assertThat(pictures).containsExactlyInAnyOrderElementsOf(ReadyMadePictures.PICTURE_IDS);
    }

    private static String sourceOf(String username) throws SQLException {
        try (Statement statement = connection.createStatement();
             ResultSet resultSet = statement.executeQuery(
                     "SELECT picture_source FROM users WHERE username = '" + username + "'")) {
            resultSet.next();
            return resultSet.getString("picture_source");
        }
    }

    private static void migrateTo(String version) {
        Flyway.configure()
                .dataSource(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword())
                .target(version)
                .load()
                .migrate();
    }
}
