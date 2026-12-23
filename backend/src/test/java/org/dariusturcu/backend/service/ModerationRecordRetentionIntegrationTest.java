package org.dariusturcu.backend.service;

import org.dariusturcu.backend.model.admin.AdminAuditAction;
import org.dariusturcu.backend.model.admin.AdminAuditLog;
import org.dariusturcu.backend.model.moderation.BlockedVideo;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.song.SongConfirmation;
import org.dariusturcu.backend.model.song.SongReport;
import org.dariusturcu.backend.model.song.SongReportStatus;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.AdminAuditLogRepository;
import org.dariusturcu.backend.repository.BlockedVideoRepository;
import org.dariusturcu.backend.repository.SongConfirmationRepository;
import org.dariusturcu.backend.repository.SongReportRepository;
import org.dariusturcu.backend.repository.SongRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.scheduling.AdminAuditRetentionSweeper;
import org.dariusturcu.backend.scheduling.SongReportRetentionSweeper;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

@Testcontainers
@SpringBootTest
class ModerationRecordRetentionIntegrationTest {

    private static final int RETENTION_YEARS = 2;
    private static final Duration BOUNDARY_MARGIN = Duration.ofMinutes(1);
    private static final int YOUTUBE_ID_LENGTH = 11;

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
        registry.add("jwt.secret", () -> "matrix-test-signing-secret-of-sufficient-length");
        registry.add("ai.service.internal-api-key", () -> "matrix-test-internal-api-key");
        registry.add("spring.security.oauth2.client.registration.google.client-id", () -> "matrix-test-client-id");
        registry.add("spring.security.oauth2.client.registration.google.client-secret", () -> "matrix-test-client-secret");
        registry.add("app.oauth2.redirect-uri", () -> "http://localhost:3000/oauth2/redirect");
        registry.add("frontend.url", () -> "http://localhost:3000");
    }

    // The migrated schema carries the real foreign keys and cascades.
    @BeforeAll
    static void migrateTransactionalSchema() {
        Flyway.configure()
                .dataSource(transactionalDatabase.getJdbcUrl(), transactionalDatabase.getUsername(),
                        transactionalDatabase.getPassword())
                .load()
                .migrate();
    }

    @Autowired
    private SongReportRetentionSweeper songReportRetentionSweeper;
    @Autowired
    private AdminAuditRetentionSweeper adminAuditRetentionSweeper;
    @Autowired
    private SongReportRepository songReportRepository;
    @Autowired
    private SongConfirmationRepository songConfirmationRepository;
    @Autowired
    private AdminAuditLogRepository adminAuditLogRepository;
    @Autowired
    private BlockedVideoRepository blockedVideoRepository;
    @Autowired
    private SongRepository songRepository;
    @Autowired
    private UserRepository userRepository;

    @BeforeEach
    void resetState() {
        songReportRepository.deleteAll();
        songConfirmationRepository.deleteAll();
        adminAuditLogRepository.deleteAll();
        blockedVideoRepository.deleteAll();
    }

    @Test
    void deletesOnlySongReportsOlderThanTwoYears() {
        User reporter = persistUser();
        Song song = persistSong();
        SongReport justOver = persistReport(persistUser(), song, SongReportStatus.OPEN, justOverTheLimit());
        SongReport resolvedJustOver = persistReport(persistUser(), song, SongReportStatus.UPHELD, justOverTheLimit());
        SongReport justUnder = persistReport(reporter, song, SongReportStatus.DISMISSED, justUnderTheLimit());
        SongConfirmation oldConfirmation = persistConfirmation(reporter, song, justOverTheLimit());

        songReportRetentionSweeper.sweep();

        assertThat(songReportRepository.findById(justOver.getId())).isEmpty();
        assertThat(songReportRepository.findById(resolvedJustOver.getId())).isEmpty();
        assertThat(songReportRepository.findById(justUnder.getId())).isPresent();
        assertThat(songConfirmationRepository.findById(oldConfirmation.getId())).isPresent();
        assertThat(songRepository.findById(song.getId())).isPresent();
        assertThat(userRepository.findById(reporter.getId())).isPresent();
    }

    @Test
    void deletesOnlyAdminActionRecordsOlderThanTwoYears() {
        AdminAuditLog justOver = persistAuditEntry(justOverTheLimit());
        AdminAuditLog justUnder = persistAuditEntry(justUnderTheLimit());
        String blockedYoutubeId = randomYoutubeId();
        blockedVideoRepository.save(new BlockedVideo(blockedYoutubeId, justOverTheLimit()));

        adminAuditRetentionSweeper.sweep();

        assertThat(adminAuditLogRepository.findById(justOver.getId())).isEmpty();
        assertThat(adminAuditLogRepository.findById(justUnder.getId())).isPresent();
        assertThat(blockedVideoRepository.existsById(blockedYoutubeId)).isTrue();
    }

    private static Instant retentionLimit() {
        return OffsetDateTime.now(ZoneOffset.UTC).minusYears(RETENTION_YEARS).toInstant();
    }

    private static Instant justOverTheLimit() {
        return retentionLimit().minus(BOUNDARY_MARGIN);
    }

    private static Instant justUnderTheLimit() {
        return retentionLimit().plus(BOUNDARY_MARGIN);
    }

    private static String randomYoutubeId() {
        return UUID.randomUUID().toString().substring(0, YOUTUBE_ID_LENGTH);
    }

    private User persistUser() {
        String username = "user-" + randomYoutubeId();
        User user = new User();
        user.setUsername(username);
        user.setEmail(username + "@example.com");
        user.setPassword("securePassword123!");
        user.setRole(Role.USER);
        user.setEmailVerified(true);
        user.setCreatedAt(Instant.now());
        return userRepository.save(user);
    }

    private Song persistSong() {
        Song song = new Song();
        song.setTitle("Retention Song");
        song.setReleaseYear(1999);
        song.setYoutubeId(randomYoutubeId());
        return songRepository.save(song);
    }

    private SongReport persistReport(User reporter, Song song, SongReportStatus status, Instant createdAt) {
        SongReport report = new SongReport();
        report.setReporter(reporter);
        report.setSong(song);
        report.setMessage("Wrong year");
        report.setStatus(status);
        report.setCreatedAt(createdAt);
        return songReportRepository.save(report);
    }

    private SongConfirmation persistConfirmation(User user, Song song, Instant createdAt) {
        SongConfirmation confirmation = new SongConfirmation();
        confirmation.setUser(user);
        confirmation.setSong(song);
        confirmation.setCreatedAt(createdAt);
        return songConfirmationRepository.save(confirmation);
    }

    private AdminAuditLog persistAuditEntry(Instant createdAt) {
        AdminAuditLog entry = new AdminAuditLog();
        entry.setActorUsername("admin");
        entry.setAction(AdminAuditAction.SONG_TAKEDOWN);
        entry.setCreatedAt(createdAt);
        return adminAuditLogRepository.save(entry);
    }
}
