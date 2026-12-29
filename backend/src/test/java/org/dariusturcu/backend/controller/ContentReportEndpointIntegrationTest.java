package org.dariusturcu.backend.controller;

import org.dariusturcu.backend.model.admin.AdminAuditAction;
import org.dariusturcu.backend.model.group.ChatMessage;
import org.dariusturcu.backend.model.group.DjMode;
import org.dariusturcu.backend.model.group.Group;
import org.dariusturcu.backend.model.group.GroupStatus;
import org.dariusturcu.backend.model.group.Member;
import org.dariusturcu.backend.model.moderation.ContentReport;
import org.dariusturcu.backend.model.moderation.ContentReportStatus;
import org.dariusturcu.backend.model.moderation.ContentReportTargetType;
import org.dariusturcu.backend.model.playlist.Playlist;
import org.dariusturcu.backend.model.playlist.PlaylistMembership;
import org.dariusturcu.backend.model.user.AuthProvider;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.ratelimit.RateLimitTestSupport;
import org.dariusturcu.backend.ratelimit.RateLimitingFilter;
import org.dariusturcu.backend.repository.BlockedVideoRepository;
import org.dariusturcu.backend.repository.AdminAuditLogRepository;
import org.dariusturcu.backend.repository.ChatMessageRepository;
import org.dariusturcu.backend.repository.ContentReportRepository;
import org.dariusturcu.backend.repository.GroupRepository;
import org.dariusturcu.backend.repository.PlaylistRepository;
import org.dariusturcu.backend.repository.UserPictureRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.UserPrincipal;
import org.dariusturcu.backend.service.ContentReportRetentionService;
import org.dariusturcu.backend.model.moderation.TakedownRequest;
import org.dariusturcu.backend.model.moderation.TakedownTargetType;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.song.UpdateSongRequest;
import org.dariusturcu.backend.model.song.VerificationStatus;
import org.dariusturcu.backend.repository.MemberRepository;
import org.dariusturcu.backend.repository.PlaylistMembershipRepository;
import org.dariusturcu.backend.repository.SongRepository;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import tools.jackson.databind.ObjectMapper;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Testcontainers
@SpringBootTest
@AutoConfigureMockMvc
class ContentReportEndpointIntegrationTest {

    private static final String REPORT_BODY = "{\"message\":\"This is abusive\"}";
    private static final int REPORTS_ALLOWED_PER_MINUTE = 5;
    private static final long MISSING_ID = 999_999L;
    private static final int REPORTS_ALLOWED_PER_DAY = 20;
    private static final int COOLDOWN_DAYS = 7;
    private static final int RETENTION_DAYS = 90;
    private static final String TAKEDOWN_REASON = "Notice received by email";
    private static final String PICTURE_URL = "https://pictures.example.com/me.png";

    private static final String TRANSACTIONAL_DATABASE_IMAGE = "pgvector/pgvector:pg18";
    private static final String ANALYTICS_DATABASE_IMAGE = "postgres:18";
    private static final String PLACEHOLDER_JWT_SECRET = "matrix-test-signing-secret-of-sufficient-length";
    private static final String PLACEHOLDER_INTERNAL_API_KEY = "matrix-test-internal-api-key";
    private static final String PLACEHOLDER_OAUTH_CLIENT_ID = "matrix-test-oauth-client-id";
    private static final String PLACEHOLDER_OAUTH_CLIENT_SECRET = "matrix-test-oauth-client-secret";
    private static final String PLACEHOLDER_FRONTEND_URL = "http://localhost:3000";
    @Container
    static final PostgreSQLContainer<?> transactionalDatabase =
            new PostgreSQLContainer<>(TRANSACTIONAL_DATABASE_IMAGE);

    @Container
    static final PostgreSQLContainer<?> analyticsDatabase =
            new PostgreSQLContainer<>(ANALYTICS_DATABASE_IMAGE);

    @DynamicPropertySource
    static void registerContextProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", transactionalDatabase::getJdbcUrl);
        registry.add("spring.datasource.username", transactionalDatabase::getUsername);
        registry.add("spring.datasource.password", transactionalDatabase::getPassword);
        registry.add("spring.flyway.enabled", () -> false);
        registry.add("analytics.datasource.url", analyticsDatabase::getJdbcUrl);
        registry.add("analytics.datasource.username", analyticsDatabase::getUsername);
        registry.add("analytics.datasource.password", analyticsDatabase::getPassword);
        registry.add("jwt.secret", () -> PLACEHOLDER_JWT_SECRET);
        registry.add("ai.service.internal-api-key", () -> PLACEHOLDER_INTERNAL_API_KEY);
        registry.add("spring.security.oauth2.client.registration.google.client-id", () -> PLACEHOLDER_OAUTH_CLIENT_ID);
        registry.add("spring.security.oauth2.client.registration.google.client-secret", () -> PLACEHOLDER_OAUTH_CLIENT_SECRET);
        registry.add("app.oauth2.redirect-uri", () -> PLACEHOLDER_FRONTEND_URL + "/oauth2/redirect");
        registry.add("frontend.url", () -> PLACEHOLDER_FRONTEND_URL);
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

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private RateLimitingFilter rateLimitingFilter;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private PlaylistRepository playlistRepository;
    @Autowired
    private GroupRepository groupRepository;
    @Autowired
    private BlockedVideoRepository blockedVideoRepository;
    @Autowired
    private ChatMessageRepository chatMessageRepository;
    @Autowired
    private ContentReportRepository contentReportRepository;
    @Autowired
    private MemberRepository memberRepository;
    @Autowired
    private PlaylistMembershipRepository playlistMembershipRepository;
    @Autowired
    private SongRepository songRepository;
    @Autowired
    private AdminAuditLogRepository adminAuditLogRepository;
    @Autowired
    private ContentReportRetentionService contentReportRetentionService;
    @Autowired
    private UserPictureRepository userPictureRepository;
    @Autowired
    private ObjectMapper objectMapper;

    @BeforeEach
    void resetState() {
        RateLimitTestSupport.reset(rateLimitingFilter);
        contentReportRepository.deleteAll();
        adminAuditLogRepository.deleteAll();
    }

    @Test
    void guestIsRefusedEveryReportRoute() throws Exception {
        User guest = persistUser(unique("guest"), Role.USER);
        guest.setAuthProvider(AuthProvider.GUEST);
        report(guest, "/api/playlists/1/reports").andExpect(status().isForbidden());
        report(guest, "/api/users/1/reports").andExpect(status().isForbidden());
        report(guest, "/api/groups/1/chat/messages/1/reports").andExpect(status().isForbidden());
    }

    @Test
    void playlistReportNeedsReadAccessAndRefusesTheOwnerAndDuplicates() throws Exception {
        User owner = persistUser(unique("owner"), Role.USER);
        User viewer = persistUser(unique("viewer"), Role.USER);
        Playlist privatePlaylist = persistPlaylist(owner, false);
        Playlist publicPlaylist = persistPlaylist(owner, true);

        String hidden = report(viewer, "/api/playlists/" + privatePlaylist.getId() + "/reports")
                .andExpect(status().isNotFound())
                .andReturn().getResponse().getContentAsString();
        String missing = report(viewer, "/api/playlists/" + MISSING_ID + "/reports")
                .andExpect(status().isNotFound())
                .andReturn().getResponse().getContentAsString();
        assertThat(errorMessage(hidden)).isEqualTo(errorMessage(missing)
                .replace(String.valueOf(MISSING_ID), String.valueOf(privatePlaylist.getId())));
        report(owner, "/api/playlists/" + publicPlaylist.getId() + "/reports").andExpect(status().isConflict());
        report(viewer, "/api/playlists/" + publicPlaylist.getId() + "/reports").andExpect(status().isCreated());
        report(viewer, "/api/playlists/" + publicPlaylist.getId() + "/reports").andExpect(status().isConflict());
        report(viewer, "/api/playlists/" + MISSING_ID + "/reports").andExpect(status().isNotFound());
        RateLimitTestSupport.reset(rateLimitingFilter);
        mockMvc.perform(post("/api/playlists/" + publicPlaylist.getId() + "/reports").with(csrf())
                        .with(authentication(authFor(viewer)))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"message\":\" \"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void userReportNeedsASharedGroupOrPlaylistOrAListedPlaylist() throws Exception {
        User target = persistUser(unique("target"), Role.USER);
        User stranger = persistUser(unique("stranger"), Role.USER);
        User groupMate = persistUser(unique("mate"), Role.USER);
        persistGroup(target, groupMate);

        report(stranger, "/api/users/" + target.getId() + "/reports").andExpect(status().isNotFound());
        report(target, "/api/users/" + target.getId() + "/reports").andExpect(status().isConflict());
        report(groupMate, "/api/users/" + target.getId() + "/reports").andExpect(status().isCreated());

        persistPlaylist(target, true);
        report(stranger, "/api/users/" + target.getId() + "/reports").andExpect(status().isCreated());
    }

    @Test
    void chatReportIsOpenToOtherGroupMembersOnly() throws Exception {
        User sender = persistUser(unique("sender"), Role.USER);
        User listener = persistUser(unique("listener"), Role.USER);
        User outsider = persistUser(unique("outsider"), Role.USER);
        ChatMessage message = persistMessage(persistGroup(sender, listener), sender);
        String path = chatReportPath(message);

        report(outsider, path).andExpect(status().isNotFound());
        report(sender, path).andExpect(status().isConflict());
        report(listener, path).andExpect(status().isCreated());
    }

    @Test
    void reportCreationIsRateLimited() throws Exception {
        User viewer = persistUser(unique("flooder"), Role.USER);
        for (int attempt = 0; attempt < REPORTS_ALLOWED_PER_MINUTE; attempt++) {
            report(viewer, "/api/playlists/" + MISSING_ID + "/reports").andExpect(status().isNotFound());
        }
        report(viewer, "/api/playlists/" + MISSING_ID + "/reports")
                .andExpect(status().is(HttpStatus.TOO_MANY_REQUESTS.value()));
    }

    @Test
    void queueIsAdminOnlyAndCarriesNoReporterIdentity() throws Exception {
        User owner = persistUser(unique("owner"), Role.USER);
        User reporter = persistUser(unique("secretreporter"), Role.USER);
        Playlist playlist = persistPlaylist(owner, true);
        report(reporter, "/api/playlists/" + playlist.getId() + "/reports").andExpect(status().isCreated());

        mockMvc.perform(get("/api/admin/content-reports/queue").with(authentication(authFor(owner))))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/admin/content-reports/queue").with(authentication(authFor(persistAdmin()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].targetType").value(ContentReportTargetType.PLAYLIST.name()))
                .andExpect(jsonPath("$.items[0].ownerUsername").value(owner.getUsername()))
                .andExpect(jsonPath("$.items[0].reports[0].message").value("This is abusive"))
                .andExpect(content().string(not(containsString(reporter.getUsername()))))
                .andExpect(content().string(not(containsString("reporter"))));
    }

    @Test
    void hidingAPlaylistRemovesItFromExploreRefusesSavesAndIsAudited() throws Exception {
        User owner = persistUser(unique("owner"), Role.USER);
        User viewer = persistUser(unique("viewer"), Role.USER);
        User admin = persistAdmin();
        Playlist playlist = persistPlaylist(owner, true);
        report(viewer, "/api/playlists/" + playlist.getId() + "/reports").andExpect(status().isCreated());

        adminPost(admin, "/api/admin/content-reports/playlists/" + playlist.getId() + "/hide")
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/playlists/public").param("search", playlist.getName())
                        .with(authentication(authFor(viewer))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(0));
        mockMvc.perform(post("/api/playlists/" + playlist.getId() + "/save").with(csrf())
                        .with(authentication(authFor(viewer))))
                .andExpect(status().isConflict());
        assertThat(contentReportRepository.findByStatusOrderByCreatedAtAscIdAsc(ContentReportStatus.UPHELD)).hasSize(1);
        assertThat(adminAuditLogRepository.findAll()).extracting(entry -> entry.getAction())
                .containsExactly(AdminAuditAction.PLAYLIST_HIDE);
    }

    @Test
    void deletingAReportedMessageRemovesItAndIsAudited() throws Exception {
        User sender = persistUser(unique("sender"), Role.USER);
        User listener = persistUser(unique("listener"), Role.USER);
        User admin = persistAdmin();
        ChatMessage message = persistMessage(persistGroup(sender, listener), sender);
        String deletePath = "/api/admin/content-reports/chat-messages/" + message.getId() + "/delete";

        adminPost(admin, deletePath).andExpect(status().isConflict());
        report(listener, chatReportPath(message)).andExpect(status().isCreated());
        adminPost(listener, deletePath).andExpect(status().isForbidden());
        adminPost(admin, deletePath).andExpect(status().isNoContent());

        assertThat(chatMessageRepository.findById(message.getId())).isEmpty();
        assertThat(adminAuditLogRepository.findAll()).extracting(entry -> entry.getAction())
                .containsExactly(AdminAuditAction.CHAT_MESSAGE_DELETE);
    }

    @Test
    void resolveAndDismissCloseReportsAndAreAudited() throws Exception {
        User target = persistUser(unique("target"), Role.USER);
        User groupMate = persistUser(unique("mate"), Role.USER);
        User admin = persistAdmin();
        persistGroup(target, groupMate);
        String userPath = "/api/users/" + target.getId() + "/reports";
        String adminPath = "/api/admin/content-reports/USER/" + target.getId();

        report(groupMate, userPath).andExpect(status().isCreated());
        adminPost(admin, adminPath + "/resolve").andExpect(status().isNoContent());
        report(groupMate, userPath).andExpect(status().isCreated());
        adminPost(admin, adminPath + "/dismiss").andExpect(status().isNoContent());
        adminPost(admin, adminPath + "/dismiss").andExpect(status().isConflict());

        assertThat(adminAuditLogRepository.findAll()).extracting(entry -> entry.getAction())
                .containsExactlyInAnyOrder(
                        AdminAuditAction.CONTENT_REPORT_RESOLVE, AdminAuditAction.CONTENT_REPORT_DISMISS);
    }

    @Test
    void reportsAboutADeletedAccountStayReviewable() throws Exception {
        User target = persistUser(unique("leaving"), Role.USER);
        User viewer = persistUser(unique("viewer"), Role.USER);
        User admin = persistAdmin();
        Playlist playlist = persistPlaylist(target, true);
        report(viewer, "/api/users/" + target.getId() + "/reports").andExpect(status().isCreated());

        playlistRepository.delete(playlist);
        userRepository.delete(target);

        mockMvc.perform(get("/api/admin/content-reports/queue").with(authentication(authFor(admin))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].label").value(target.getUsername()))
                .andExpect(jsonPath("$.items[0].targetExists").value(false))
                .andExpect(jsonPath("$.items[0].accountId").isEmpty());
        assertThat(contentReportRepository.findAll()).extracting(ContentReport::getTargetUserId)
                .containsOnlyNulls();
        adminPost(admin, "/api/admin/content-reports/USER/" + target.getId() + "/resolve")
                .andExpect(status().isNoContent());
    }

    @Test
    void aDismissedTargetCannotBeReportedAgainByTheSameReporterDuringTheCooldown() throws Exception {
        User target = persistUser(unique("target"), Role.USER);
        User groupMate = persistUser(unique("mate"), Role.USER);
        User admin = persistAdmin();
        persistGroup(target, groupMate);
        persistPlaylist(target, true);
        String userPath = "/api/users/" + target.getId() + "/reports";

        report(groupMate, userPath).andExpect(status().isCreated());
        adminPost(admin, "/api/admin/content-reports/USER/" + target.getId() + "/dismiss")
                .andExpect(status().isNoContent());

        report(groupMate, userPath).andExpect(status().isConflict());
        report(persistUser(unique("other"), Role.USER), userPath).andExpect(status().isCreated());

        ContentReport dismissed = contentReportRepository
                .findByStatusOrderByCreatedAtAscIdAsc(ContentReportStatus.DISMISSED).getFirst();
        dismissed.setResolvedAt(Instant.now().minus(Duration.ofDays(COOLDOWN_DAYS + 1)));
        contentReportRepository.save(dismissed);
        report(groupMate, userPath).andExpect(status().isCreated());
    }

    @Test
    void aReporterCannotPassTheDailyCap() throws Exception {
        User reporter = persistUser(unique("busy"), Role.USER);
        User owner = persistUser(unique("owner"), Role.USER);
        for (int filed = 0; filed < REPORTS_ALLOWED_PER_DAY; filed++) {
            RateLimitTestSupport.reset(rateLimitingFilter);
            report(reporter, "/api/playlists/" + persistPlaylist(owner, true).getId() + "/reports")
                    .andExpect(status().isCreated());
        }
        RateLimitTestSupport.reset(rateLimitingFilter);
        String oneMore = "/api/playlists/" + persistPlaylist(owner, true).getId() + "/reports";

        report(reporter, oneMore).andExpect(status().is(HttpStatus.TOO_MANY_REQUESTS.value()));

        List<ContentReport> filed = contentReportRepository.findAll();
        contentReportRepository.deleteAll();
        filed.forEach(earlier -> persistReport(reporter, earlier.getTargetId(),
                Instant.now().minus(Duration.ofDays(2))));
        report(reporter, oneMore).andExpect(status().isCreated());
    }

    @Test
    void queueIsPagedByTargetWithTheOldestFirst() throws Exception {
        User owner = persistUser(unique("owner"), Role.USER);
        User viewer = persistUser(unique("viewer"), Role.USER);
        User admin = persistAdmin();
        Playlist first = persistPlaylist(owner, true);
        Playlist second = persistPlaylist(owner, true);
        report(viewer, "/api/playlists/" + first.getId() + "/reports").andExpect(status().isCreated());
        report(viewer, "/api/playlists/" + second.getId() + "/reports").andExpect(status().isCreated());
        report(persistUser(unique("late"), Role.USER), "/api/playlists/" + first.getId() + "/reports")
                .andExpect(status().isCreated());

        mockMvc.perform(get("/api/admin/content-reports/queue").param("size", "1")
                        .with(authentication(authFor(admin))))
                .andExpect(jsonPath("$.totalElements").value(2))
                .andExpect(jsonPath("$.totalPages").value(2))
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].targetId").value(first.getId()))
                .andExpect(jsonPath("$.items[0].reports.length()").value(2));
        mockMvc.perform(get("/api/admin/content-reports/queue").param("size", "1").param("page", "1")
                        .with(authentication(authFor(admin))))
                .andExpect(jsonPath("$.items[0].targetId").value(second.getId()));
        mockMvc.perform(get("/api/admin/content-reports/queue").param("size", "51")
                        .with(authentication(authFor(admin))))
                .andExpect(status().isBadRequest());
    }

    @Test
    void theSweepRemovesOnlyClosedReportsPastTheRetentionLimit() {
        User reporter = persistUser(unique("reporter"), Role.USER);
        Instant expired = Instant.now().minus(Duration.ofDays(RETENTION_DAYS + 1));
        ContentReport oldClosed = persistReport(reporter, 1L, expired);
        oldClosed.close(ContentReportStatus.DISMISSED, expired);
        contentReportRepository.save(oldClosed);
        ContentReport recentlyClosed = persistReport(reporter, 2L, expired);
        recentlyClosed.close(ContentReportStatus.UPHELD, Instant.now());
        contentReportRepository.save(recentlyClosed);
        ContentReport oldOpen = persistReport(reporter, 3L, expired);

        assertThat(contentReportRetentionService.purgeClosedReports()).isEqualTo(1);

        assertThat(contentReportRepository.findAll()).extracting(ContentReport::getId)
                .containsExactlyInAnyOrder(recentlyClosed.getId(), oldOpen.getId());
    }

    @Test
    void takingDownAPlaylistDeletesItClosesItsReportsAndRecordsTheReason() throws Exception {
        User owner = persistUser(unique("owner"), Role.USER);
        User viewer = persistUser(unique("viewer"), Role.USER);
        User admin = persistAdmin();
        Playlist playlist = persistPlaylist(owner, true);
        report(viewer, "/api/playlists/" + playlist.getId() + "/reports").andExpect(status().isCreated());

        mockMvc.perform(get("/api/admin/takedowns/target").param("targetType", "PLAYLIST")
                        .param("reference", String.valueOf(playlist.getId()))
                        .with(authentication(authFor(admin))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.label").value(playlist.getName()))
                .andExpect(jsonPath("$.ownerUsername").value(owner.getUsername()));
        takeDown(owner, TakedownTargetType.PLAYLIST, playlist.getId()).andExpect(status().isForbidden());
        takeDown(admin, TakedownTargetType.PLAYLIST, playlist.getId()).andExpect(status().isNoContent());

        assertThat(playlistRepository.findById(playlist.getId())).isEmpty();
        assertThat(contentReportRepository.findByStatusOrderByCreatedAtAscIdAsc(ContentReportStatus.UPHELD)).hasSize(1);
        assertThat(adminAuditLogRepository.findAll()).singleElement().satisfies(entry -> {
            assertThat(entry.getAction()).isEqualTo(AdminAuditAction.PLAYLIST_TAKEDOWN);
            assertThat(entry.getTargetId()).isEqualTo(String.valueOf(playlist.getId()));
            assertThat(entry.getDetail()).contains(playlist.getName()).contains(TAKEDOWN_REASON);
        });
        takeDown(admin, TakedownTargetType.PLAYLIST, playlist.getId()).andExpect(status().isNotFound());
    }

    @Test
    void takingDownPicturesClearsEveryCopyOfThem() throws Exception {
        User target = persistUser(unique("pictured"), Role.USER);
        User groupMate = persistUser(unique("mate"), Role.USER);
        User admin = persistAdmin();
        target.setImageUrl(PICTURE_URL);
        target = userRepository.save(target);
        userPictureRepository.replaceImage(target.getId(), new byte[]{1});
        Group group = persistGroup(target, groupMate);
        group.getMembers().getFirst().setAvatarUrl(PICTURE_URL);
        groupRepository.save(group);
        Playlist playlist = persistPlaylist(target, false);
        playlist.getMemberships().getFirst().setAvatarUrl(PICTURE_URL);
        playlistRepository.save(playlist);

        mockMvc.perform(get("/api/admin/takedowns/target").param("targetType", "PROFILE_PICTURES")
                        .param("reference", target.getUsername().toUpperCase())
                        .with(authentication(authFor(admin))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.targetId").value(target.getId()));
        takeDown(admin, TakedownTargetType.PROFILE_PICTURES, target.getId()).andExpect(status().isNoContent());

        User cleared = userRepository.findById(target.getId()).orElseThrow();
        assertThat(cleared.getImageUrl()).isNull();
        assertThat(cleared.getUploadedPictureUrl()).isNull();
        assertThat(cleared.isProviderPictureRemoved()).isTrue();
        String readyMadePictureUrl = cleared.getReadyMadePictureUrl();
        assertThat(cleared.getPictureUrl()).isEqualTo(readyMadePictureUrl);
        assertThat(memberRepository.findByUser(cleared).orElseThrow().getAvatarUrl()).isEqualTo(readyMadePictureUrl);
        assertThat(playlistMembershipRepository.findByUserId(cleared.getId()))
                .extracting(PlaylistMembership::getAvatarUrl).containsOnly(readyMadePictureUrl);
        assertThat(adminAuditLogRepository.findAll()).extracting(entry -> entry.getAction())
                .containsExactly(AdminAuditAction.PICTURES_TAKEDOWN);
    }

    @Test
    void takingDownASongDeletesItAndRecordsIt() throws Exception {
        User admin = persistAdmin();
        Song song = new Song();
        song.setTitle(unique("song"));
        song.setReleaseYear(1999);
        song.setYoutubeId(unique("video"));
        song = songRepository.save(song);

        takeDown(admin, TakedownTargetType.SONG, song.getId()).andExpect(status().isNoContent());

        assertThat(songRepository.findById(song.getId())).isEmpty();
        assertThat(blockedVideoRepository.existsById(song.getYoutubeId())).isTrue();
        assertThat(adminAuditLogRepository.findAll()).extracting(entry -> entry.getAction())
                .containsExactly(AdminAuditAction.SONG_TAKEDOWN);
        takeDown(admin, TakedownTargetType.SONG, MISSING_ID).andExpect(status().isNotFound());
    }

    @Test
    void editingASongCannotSwitchToABlockedVideoId() throws Exception {
        User admin = persistAdmin();
        User owner = persistUser(unique("owner"), Role.USER);
        Playlist playlist = persistPlaylist(owner, false);

        Song blockedSong = new Song();
        blockedSong.setTitle(unique("blocked"));
        blockedSong.setReleaseYear(1999);
        blockedSong.setYoutubeId("Blocked1234");
        blockedSong = songRepository.save(blockedSong);

        Song editableSong = new Song();
        editableSong.setTitle(unique("editable"));
        editableSong.setReleaseYear(2005);
        editableSong.setYoutubeId("Allowed5678");
        editableSong.setVerificationStatus(VerificationStatus.UNVERIFIED);
        editableSong = songRepository.save(editableSong);
        playlist.addSong(editableSong);
        playlistRepository.save(playlist);

        takeDown(admin, TakedownTargetType.SONG, blockedSong.getId()).andExpect(status().isNoContent());

        UpdateSongRequest updateRequest = new UpdateSongRequest(
                "Artist",
                editableSong.getTitle(),
                editableSong.getReleaseYear(),
                blockedSong.getYoutubeId(),
                "123456",
                null);
        String body = objectMapper.writeValueAsString(updateRequest);

        mockMvc.perform(patch("/api/playlists/" + playlist.getId() + "/songs/" + editableSong.getId())
                        .with(csrf())
                        .with(authentication(authFor(owner)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isConflict());

        assertThat(songRepository.findById(editableSong.getId()).orElseThrow().getYoutubeId())
                .isEqualTo("Allowed5678");
    }

    private ResultActions takeDown(User user, TakedownTargetType targetType, long targetId) throws Exception {
        String body = objectMapper.writeValueAsString(new TakedownRequest(targetType, targetId, TAKEDOWN_REASON));
        return mockMvc.perform(post("/api/admin/takedowns").with(csrf()).with(authentication(authFor(user)))
                .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private ContentReport persistReport(User reporter, long targetId, Instant createdAt) {
        ContentReport report = new ContentReport();
        report.setReporter(reporter);
        report.setTargetType(ContentReportTargetType.PLAYLIST);
        report.setTargetId(targetId);
        report.setTargetLabel("label");
        report.setMessage("message");
        report.setCreatedAt(createdAt);
        return contentReportRepository.save(report);
    }

    private String errorMessage(String body) {
        return objectMapper.readTree(body).get("message").asString();
    }

    private ResultActions report(User user, String path) throws Exception {
        return mockMvc.perform(post(path).with(csrf()).with(authentication(authFor(user)))
                .contentType(MediaType.APPLICATION_JSON).content(REPORT_BODY));
    }

    private ResultActions adminPost(User user, String path) throws Exception {
        return mockMvc.perform(post(path).with(csrf()).with(authentication(authFor(user))));
    }

    private static String chatReportPath(ChatMessage message) {
        return "/api/groups/" + message.getGroup().getId() + "/chat/messages/" + message.getId() + "/reports";
    }

    private static String unique(String prefix) {
        return prefix + UUID.randomUUID().toString().substring(0, 8);
    }

    private User persistAdmin() {
        User admin = persistUser(unique("admin"), Role.ADMIN);
        admin.setTwoFactorEnabled(true);
        return userRepository.save(admin);
    }

    private Playlist persistPlaylist(User owner, boolean isPublic) {
        Playlist playlist = new Playlist();
        playlist.setName(unique("playlist"));
        playlist.setColor("123456");
        playlist.setInviteCode(unique("code"));
        playlist.setPublic(isPublic);
        playlist.setOwner(owner);
        PlaylistMembership membership = new PlaylistMembership();
        membership.setUser(owner);
        membership.setDisplayName(owner.getUsername());
        membership.setCanRead(true);
        membership.setCanWrite(true);
        membership.setCanDelete(true);
        membership.setJoinedAt(Instant.now());
        playlist.addMembership(membership);
        return playlistRepository.save(playlist);
    }

    private Group persistGroup(User admin, User other) {
        Group group = new Group();
        group.setInviteCode(unique("invite"));
        group.setJoinCode(UUID.randomUUID().toString().substring(0, 4));
        group.setStatus(GroupStatus.OPEN);
        group.setDjMode(DjMode.ROTATING);
        group.setWinConditionCardCount(10);
        group.setCreatedAt(Instant.now());
        group.addMember(member(admin, true));
        group.addMember(member(other, false));
        return groupRepository.save(group);
    }

    private static Member member(User user, boolean isAdmin) {
        Member member = new Member();
        member.setUser(user);
        member.setDisplayName(user.getUsername());
        member.setAdmin(isAdmin);
        member.setJoinedAt(Instant.now());
        return member;
    }

    private ChatMessage persistMessage(Group group, User sender) {
        ChatMessage message = new ChatMessage();
        message.setGroup(group);
        message.setSender(sender);
        message.setContent("rude words");
        message.setCreatedAt(Instant.now());
        return chatMessageRepository.save(message);
    }

    private User persistUser(String username, Role role) {
        User user = new User();
        user.setUsername(username);
        user.setEmail(username + "@example.com");
        user.setPassword("securePassword123!");
        user.setRole(role);
        user.setEmailVerified(true);
        user.setCreatedAt(Instant.now());
        return userRepository.save(user);
    }

    private Authentication authFor(User user) {
        UserPrincipal principal = new UserPrincipal(user);
        return new UsernamePasswordAuthenticationToken(
                principal, null, principal.getAuthorities());
    }
}
