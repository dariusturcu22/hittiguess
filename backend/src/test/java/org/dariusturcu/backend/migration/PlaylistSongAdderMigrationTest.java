package org.dariusturcu.backend.migration;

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

import static org.assertj.core.api.Assertions.assertThat;

/** Verifies who becomes the adder of a song that was in a playlist before adders were stored. */
@Testcontainers
class PlaylistSongAdderMigrationTest {

    private static final String VERSION_BEFORE = "87";
    private static final String VERSION_AFTER = "88";

    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("pgvector/pgvector:pg18");

    private static Connection connection;

    @BeforeAll
    static void insertPlaylistsBeforeTheMigration() throws SQLException {
        migrateTo(VERSION_BEFORE);
        connection = DriverManager.getConnection(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword());
        try (Statement statement = connection.createStatement()) {
            statement.execute("INSERT INTO users (username) VALUES ('owner'), ('writer'), ('stranger')");
            statement.execute("INSERT INTO playlists (invite_code, owner_id) "
                    + "SELECT code, (SELECT id FROM users WHERE username = 'owner') "
                    + "FROM (VALUES ('ALONE'), ('SHARED')) AS codes (code)");
            statement.execute("INSERT INTO playlist_memberships "
                    + "(playlist_id, user_id, can_read, can_write, can_delete, display_name, joined_at) "
                    + "SELECT playlists.id, users.id, TRUE, TRUE, FALSE, users.username, NOW() FROM playlists, users "
                    + "WHERE users.username = 'owner' OR (users.username = 'writer' AND invite_code = 'SHARED')");
            insertSong(statement, "seeded", null);
            insertSong(statement, "from-writer", "writer");
            insertSong(statement, "from-stranger", "stranger");
            insertSong(statement, "imported", "stranger");
            statement.execute("INSERT INTO song_playlists (song_id, playlist_id) "
                    + "SELECT songs.id, playlists.id FROM songs, playlists");
            statement.execute("INSERT INTO playlist_import_jobs (id, playlist_id, submitted_by_username, status, created_at) "
                    + "SELECT 'job', id, 'writer', 'DONE', NOW() FROM playlists WHERE invite_code = 'SHARED'");
            statement.execute("INSERT INTO playlist_import_job_items (job_id, youtube_id, status, song_id) "
                    + "SELECT 'job', youtube_id, 'RESOLVED', id FROM songs WHERE title = 'imported'");
        }
        migrateTo(VERSION_AFTER);
    }

    @AfterAll
    static void closeConnection() throws SQLException {
        connection.close();
    }

    @Test
    void theOwnerAddedEverySongOfAPlaylistThatNobodyElseCouldChange() throws SQLException {
        assertThat(adderOf("seeded", "ALONE")).isEqualTo("owner");
        assertThat(adderOf("from-stranger", "ALONE")).isEqualTo("owner");
    }

    @Test
    void anImportNamesTheAccountThatRanIt() throws SQLException {
        assertThat(adderOf("imported", "SHARED")).isEqualTo("writer");
    }

    @Test
    void aMemberWhoBroughtTheSongIsItsAdder() throws SQLException {
        assertThat(adderOf("from-writer", "SHARED")).isEqualTo("writer");
    }

    @Test
    void aSongThatSeveralMembersCouldHaveAddedStaysWithoutAName() throws SQLException {
        assertThat(adderOf("seeded", "SHARED")).isNull();
        assertThat(adderOf("from-stranger", "SHARED")).isNull();
    }

    private static void insertSong(Statement statement, String title, String addedBy) throws SQLException {
        statement.execute("INSERT INTO songs (title, release_year, youtube_id, added_by) VALUES ('" + title + "', 1999, '"
                + title + "', (SELECT id FROM users WHERE username = '" + addedBy + "'))");
    }

    private static String adderOf(String title, String inviteCode) throws SQLException {
        try (Statement statement = connection.createStatement();
             ResultSet resultSet = statement.executeQuery("SELECT users.username FROM song_playlists link "
                     + "JOIN songs ON songs.id = link.song_id JOIN playlists ON playlists.id = link.playlist_id "
                     + "LEFT JOIN users ON users.id = link.added_by "
                     + "WHERE songs.title = '" + title + "' AND playlists.invite_code = '" + inviteCode + "'")) {
            assertThat(resultSet.next()).isTrue();
            return resultSet.getString("username");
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
