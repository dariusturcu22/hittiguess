package org.dariusturcu.backend.controller;

import org.dariusturcu.backend.model.group.MemberDTO;
import org.dariusturcu.backend.websocket.UsernameChangedEvent;
import org.dariusturcu.backend.model.group.DjMode;
import org.dariusturcu.backend.model.group.Group;
import org.dariusturcu.backend.model.group.GroupStatus;
import org.dariusturcu.backend.model.group.Member;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.PlayerStatus;
import org.dariusturcu.backend.model.session.SessionStatus;
import org.dariusturcu.backend.model.user.AuthProvider;
import org.dariusturcu.backend.model.user.PictureSource;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.ratelimit.RateLimitTestSupport;
import org.dariusturcu.backend.ratelimit.RateLimitingFilter;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.dariusturcu.backend.repository.GroupRepository;
import org.dariusturcu.backend.repository.UserPictureRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.UserPrincipal;
import org.dariusturcu.backend.service.ProfilePictureEncoder;
import org.dariusturcu.backend.websocket.GroupBroadcastEvent;
import org.dariusturcu.backend.websocket.GroupEventType;
import org.dariusturcu.backend.websocket.SessionBroadcastEvent;
import org.dariusturcu.backend.websocket.SessionEventType;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import tools.jackson.databind.ObjectMapper;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Covers the picture and the name of an account, from the change to the people who play with that account. */
@Testcontainers
@SpringBootTest
@AutoConfigureMockMvc
@RecordApplicationEvents
class ProfilePictureIntegrationTest {

    private static final String GOOGLE_PICTURE = "https://lh3.googleusercontent.com/a/profile";
    private static final String FIRST_READY_MADE_PICTURE = "fox";
    private static final String FIRST_READY_MADE_AVATAR = "guest-picture:fox";
    private static final String OTHER_READY_MADE_AVATAR = "guest-picture:shark";
    private static final String NEW_USERNAME = "brand-new-name";
    private static final String TYPED_NAME = "Party Nickname";
    private static final int PHOTO_SIZE_PIXELS = 512;
    private static final int WIN_CONDITION_CARD_COUNT = 5;
    private static final byte[] OLD_PNG_PICTURE = {(byte) 0x89, 'P', 'N', 'G'};

    private static final String TRANSACTIONAL_DATABASE_IMAGE = "pgvector/pgvector:pg18";
    private static final String ANALYTICS_DATABASE_IMAGE = "postgres:18";
    private static final String PLACEHOLDER_JWT_SECRET = "picture-test-signing-secret-of-sufficient-length";
    private static final String PLACEHOLDER_INTERNAL_API_KEY = "picture-test-internal-api-key";
    private static final String PLACEHOLDER_OAUTH_CLIENT_ID = "picture-test-oauth-client-id";
    private static final String PLACEHOLDER_OAUTH_CLIENT_SECRET = "picture-test-oauth-client-secret";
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
    private GroupRepository groupRepository;
    @Autowired
    private GameSessionRepository gameSessionRepository;
    @Autowired
    private UserPictureRepository userPictureRepository;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private ApplicationEvents applicationEvents;

    @BeforeEach
    void resetRateLimits() {
        RateLimitTestSupport.reset(rateLimitingFilter);
    }

    @Test
    void theUploadedPictureReplacesTheGooglePictureAndIsServedSharp() throws Exception {
        User user = persistUser();
        currentUser(user).andExpect(jsonPath("$.imageUrl").value(GOOGLE_PICTURE))
                .andExpect(jsonPath("$.uploadedPictureUrl").doesNotExist());

        upload(user, Color.RED);

        byte[] served = mockMvc.perform(get(uploadedPictureUrl(user)))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.IMAGE_JPEG))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, containsString("max-age=86400")))
                .andReturn().getResponse().getContentAsByteArray();
        assertThat(ImageIO.read(new ByteArrayInputStream(served)).getWidth())
                .isEqualTo(ProfilePictureEncoder.STORED_SIZE_PIXELS);
    }

    @Test
    void aNewUploadGetsANewAddressAndTheOldAddressIsNotCached() throws Exception {
        User user = persistUser();
        upload(user, Color.RED);
        String firstUrl = uploadedPictureUrl(user);
        upload(user, Color.BLUE);
        String secondUrl = uploadedPictureUrl(user);

        assertThat(secondUrl).isNotEqualTo(firstUrl);
        String etag = mockMvc.perform(get(firstUrl))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, containsString("no-cache")))
                .andReturn().getResponse().getHeader(HttpHeaders.ETAG);
        mockMvc.perform(get(secondUrl).header(HttpHeaders.IF_NONE_MATCH, etag)).andExpect(status().isNotModified());
    }

    @Test
    void aPictureFromBeforeTheJpegFormatIsStillServed() throws Exception {
        User user = persistUser();
        userPictureRepository.replaceImage(user.getId(), OLD_PNG_PICTURE);

        mockMvc.perform(get(uploadedPictureUrl(user)))
                .andExpect(content().contentType(MediaType.IMAGE_PNG))
                .andExpect(content().bytes(OLD_PNG_PICTURE));
    }

    @Test
    void anAccountWithoutAnUploadHasNoPictureToRead() throws Exception {
        mockMvc.perform(get("/api/users/" + persistUser().getId() + "/avatar")).andExpect(status().isNotFound());
    }

    @Test
    void aGuestCannotUploadButCanReadThePictureOfAnotherPlayer() throws Exception {
        User guest = persistUser();
        guest.setAuthProvider(AuthProvider.GUEST);
        guest = userRepository.save(guest);
        User host = persistUser();
        upload(host, Color.RED);

        performUpload(guest, Color.BLUE).andExpect(status().isForbidden());
        mockMvc.perform(get(uploadedPictureUrl(host)).with(authentication(authFor(guest)))).andExpect(status().isOk());
    }

    @Test
    void aNewGroupMemberCarriesTheUploadedPicture() throws Exception {
        User withUpload = persistUser();
        upload(withUpload, Color.RED);
        User withGooglePicture = persistUser();

        createGroup(withUpload).andExpect(jsonPath("$.members[0].avatarUrl").value(uploadedPictureUrl(withUpload)));
        createGroup(withGooglePicture).andExpect(jsonPath("$.members[0].avatarUrl").value(GOOGLE_PICTURE));
    }

    @Test
    void anUploadDuringAGameReachesTheOtherPlayersAtOnce() throws Exception {
        User uploader = persistUser();
        User otherPlayer = persistUser();
        Group group = persistGroup(uploader, otherPlayer);
        GameSession session = persistSession(group, uploader, otherPlayer);

        upload(uploader, Color.RED);

        String pictureUrl = uploadedPictureUrl(uploader);
        assertThat(applicationEvents.stream(GroupBroadcastEvent.class)
                .filter(event -> event.type() == GroupEventType.MEMBER_PICTURE_CHANGED)
                .flatMap(event -> event.group().members().stream())
                .filter(member -> member.userId().equals(uploader.getId())))
                .singleElement().satisfies(member -> assertThat(member.avatarUrl()).isEqualTo(pictureUrl));
        assertThat(applicationEvents.stream(SessionBroadcastEvent.class)
                .filter(event -> event.type() == SessionEventType.PLAYER_PICTURE_CHANGED)).hasSize(1);
        mockMvc.perform(get("/api/sessions/" + session.getId()).with(authentication(authFor(otherPlayer))))
                .andExpect(jsonPath("$.players[0].avatarUrl").value(pictureUrl))
                .andExpect(jsonPath("$.players[1].avatarUrl").value(GOOGLE_PICTURE));
    }

    @Test
    void aNewUsernameReachesTheLobbyAndTheGameAtOnce() throws Exception {
        User renamedPlayer = persistUser();
        User otherPlayer = persistUser();
        Group group = persistGroup(renamedPlayer, otherPlayer);
        GameSession session = persistSession(group, renamedPlayer, otherPlayer);

        rename(renamedPlayer, NEW_USERNAME);

        assertThat(applicationEvents.stream(GroupBroadcastEvent.class)
                .filter(event -> event.type() == GroupEventType.MEMBER_NAME_CHANGED)
                .flatMap(event -> event.group().members().stream())
                .map(MemberDTO::displayName))
                .containsExactlyInAnyOrder(NEW_USERNAME, otherPlayer.getUsername());
        assertThat(applicationEvents.stream(SessionBroadcastEvent.class)
                .filter(event -> event.type() == SessionEventType.PLAYER_NAME_CHANGED)).hasSize(1);
        assertThat(applicationEvents.stream(UsernameChangedEvent.class))
                .containsExactly(new UsernameChangedEvent(renamedPlayer.getId()));
        mockMvc.perform(get("/api/sessions/" + session.getId()).with(authentication(authFor(otherPlayer))))
                .andExpect(jsonPath("$.players[0].displayName").value(NEW_USERNAME))
                .andExpect(jsonPath("$.players[1].displayName").value(otherPlayer.getUsername()));
    }

    @Test
    void aNewUsernameAlsoReplacesANameTypedForOneLobby() throws Exception {
        User user = persistUser();
        mockMvc.perform(post("/api/groups").with(csrf()).with(authentication(authFor(user)))
                .contentType(MediaType.APPLICATION_JSON).content("{\"displayName\":\"" + TYPED_NAME + "\"}"));

        rename(user, "other-new-name");

        assertThat(applicationEvents.stream(GroupBroadcastEvent.class)
                .filter(event -> event.type() == GroupEventType.MEMBER_NAME_CHANGED)
                .flatMap(event -> event.group().members().stream())
                .map(MemberDTO::displayName)).containsExactly("other-new-name");
    }

    @Test
    void savingTheSameUsernameTellsNobody() throws Exception {
        User user = persistUser();
        user.setUsername("unchanged-name");
        user = userRepository.save(user);
        persistGroup(user);

        rename(user, user.getUsername());

        assertThat(applicationEvents.stream(UsernameChangedEvent.class)).isEmpty();
        assertThat(applicationEvents.stream(GroupBroadcastEvent.class)).isEmpty();
    }

    @Test
    void aNewAccountShowsAReadyMadePictureEvenWithAGooglePicture() throws Exception {
        User user = new User();
        String username = "new-" + UUID.randomUUID();
        user.setUsername(username);
        user.setEmail(username + "@example.test");
        user.setImageUrl(GOOGLE_PICTURE);
        user.setAuthProvider(AuthProvider.GOOGLE);
        user.setRole(Role.USER);
        user = userRepository.save(user);

        currentUser(user).andExpect(jsonPath("$.pictureSource").value("READY_MADE"))
                .andExpect(jsonPath("$.pictureUrl").value("guest-picture:" + user.getReadyMadePicture()));
    }

    @Test
    void anAccountSwitchesBetweenItsPicturesAndKeepsTheUpload() throws Exception {
        User user = persistUser();
        upload(user, Color.RED);
        String uploadedUrl = uploadedPictureUrl(user);
        expectPicture(user, uploadedUrl);

        choosePicture(user, "{\"source\":\"READY_MADE\",\"readyMadePicture\":\"shark\"}").andExpect(status().isNoContent());
        expectPicture(user, OTHER_READY_MADE_AVATAR);
        choosePicture(user, "{\"source\":\"PROVIDER\"}").andExpect(status().isNoContent());
        expectPicture(user, GOOGLE_PICTURE);
        choosePicture(user, "{\"source\":\"UPLOADED\"}").andExpect(status().isNoContent());
        expectPicture(user, uploadedUrl);
    }

    @Test
    void aSwitchReachesTheLobbyOfTheAccount() throws Exception {
        User user = persistUser();
        Group group = persistGroup(user);

        choosePicture(user, "{\"source\":\"READY_MADE\",\"readyMadePicture\":\"shark\"}").andExpect(status().isNoContent());

        mockMvc.perform(get("/api/groups/" + group.getId()).with(authentication(authFor(user))))
                .andExpect(jsonPath("$.members[0].avatarUrl").value(OTHER_READY_MADE_AVATAR));
    }

    @Test
    void aPictureThatTheAccountDoesNotHaveIsRefused() throws Exception {
        User user = persistUser();
        user.setImageUrl(null);
        user = userRepository.save(user);

        for (String request : List.of(
                "{\"source\":\"UPLOADED\"}",
                "{\"source\":\"PROVIDER\"}",
                "{\"source\":\"READY_MADE\"}",
                "{\"source\":\"READY_MADE\",\"readyMadePicture\":\"dragon\"}",
                "{}")) {
            choosePicture(user, request).andExpect(status().isBadRequest());
        }
    }

    @Test
    void deletingTheShownUploadReturnsToTheReadyMadePicture() throws Exception {
        User user = persistUser();
        upload(user, Color.RED);
        String uploadedUrl = uploadedPictureUrl(user);

        deletePicture(user).andExpect(status().isNoContent());

        expectPicture(user, FIRST_READY_MADE_AVATAR);
        mockMvc.perform(get(uploadedUrl)).andExpect(status().isNotFound());
    }

    @Test
    void deletingAnUploadThatIsNotShownKeepsTheShownPicture() throws Exception {
        User user = persistUser();
        upload(user, Color.RED);
        choosePicture(user, "{\"source\":\"PROVIDER\"}").andExpect(status().isNoContent());

        deletePicture(user).andExpect(status().isNoContent());

        expectPicture(user, GOOGLE_PICTURE);
    }

    @Test
    void aGuestCannotChangeAnAccountPicture() throws Exception {
        User guest = persistUser();
        guest.setAuthProvider(AuthProvider.GUEST);
        guest = userRepository.save(guest);

        choosePicture(guest, "{\"source\":\"READY_MADE\",\"readyMadePicture\":\"shark\"}").andExpect(status().isForbidden());
        deletePicture(guest).andExpect(status().isForbidden());
    }

    @Test
    void aTakedownDuringAGameReachesTheOtherPlayersAtOnce() throws Exception {
        User target = persistUser();
        User otherPlayer = persistUser();
        User admin = persistUser();
        admin.setRole(Role.ADMIN);
        admin.setTwoFactorEnabled(true);
        admin = userRepository.save(admin);
        GameSession session = persistSession(persistGroup(target, otherPlayer), target, otherPlayer);

        mockMvc.perform(post("/api/admin/takedowns").with(csrf()).with(authentication(authFor(admin)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"targetType\":\"PROFILE_PICTURES\",\"targetId\":" + target.getId() + ",\"reason\":\"Notice\"}"))
                .andExpect(status().isNoContent());

        assertThat(applicationEvents.stream(GroupBroadcastEvent.class)
                .filter(event -> event.type() == GroupEventType.MEMBER_PICTURE_CHANGED)
                .flatMap(event -> event.group().members().stream())
                .filter(member -> member.userId().equals(target.getId())))
                .singleElement().satisfies(member -> assertThat(member.avatarUrl()).isEqualTo(FIRST_READY_MADE_AVATAR));
        assertThat(applicationEvents.stream(SessionBroadcastEvent.class)
                .filter(event -> event.type() == SessionEventType.PLAYER_PICTURE_CHANGED)).hasSize(1);
        mockMvc.perform(get("/api/sessions/" + session.getId()).with(authentication(authFor(otherPlayer))))
                .andExpect(jsonPath("$.players[0].avatarUrl").value(FIRST_READY_MADE_AVATAR));
    }

    private ResultActions choosePicture(User user, String request) throws Exception {
        return mockMvc.perform(put("/api/users/me/picture").with(csrf()).with(authentication(authFor(user)))
                .contentType(MediaType.APPLICATION_JSON).content(request));
    }

    private ResultActions deletePicture(User user) throws Exception {
        return mockMvc.perform(delete("/api/users/me/avatar").with(csrf()).with(authentication(authFor(user))));
    }

    private void expectPicture(User user, String pictureUrl) throws Exception {
        currentUser(user).andExpect(jsonPath("$.pictureUrl").value(pictureUrl));
    }

    private void upload(User user, Color color) throws Exception {
        performUpload(user, color).andExpect(status().isOk());
    }

    private void rename(User user, String username) throws Exception {
        mockMvc.perform(patch("/api/users/me").with(csrf()).with(authentication(authFor(user)))
                .contentType(MediaType.APPLICATION_JSON).content("{\"username\":\"" + username + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value(username));
    }

    private ResultActions performUpload(User user, Color color) throws Exception {
        MockMultipartFile picture = new MockMultipartFile("avatar", "me.jpg", MediaType.IMAGE_JPEG_VALUE, photo(color));
        return mockMvc.perform(multipart(HttpMethod.PUT, "/api/users/me/avatar").file(picture)
                .with(csrf()).with(authentication(authFor(user))));
    }

    private static byte[] photo(Color color) throws IOException {
        BufferedImage image = new BufferedImage(PHOTO_SIZE_PIXELS, PHOTO_SIZE_PIXELS, BufferedImage.TYPE_INT_RGB);
        Graphics2D graphics = image.createGraphics();
        graphics.setColor(color);
        graphics.fillRect(0, 0, PHOTO_SIZE_PIXELS, PHOTO_SIZE_PIXELS);
        graphics.dispose();
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        ImageIO.write(image, "jpeg", output);
        return output.toByteArray();
    }

    private ResultActions currentUser(User user) throws Exception {
        return mockMvc.perform(get("/api/users/me").with(authentication(authFor(user))));
    }

    private String uploadedPictureUrl(User user) throws Exception {
        return objectMapper.readTree(currentUser(user).andReturn().getResponse().getContentAsString())
                .get("uploadedPictureUrl").asString();
    }

    private ResultActions createGroup(User user) throws Exception {
        return mockMvc.perform(post("/api/groups").with(csrf())
                .with(authentication(authFor(userRepository.findById(user.getId()).orElseThrow())))
                .contentType(MediaType.APPLICATION_JSON).content("{}"));
    }

    private static Authentication authFor(User user) {
        UserPrincipal principal = new UserPrincipal(user);
        return new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities());
    }

    private User persistUser() {
        User user = new User();
        String username = "picture-" + UUID.randomUUID();
        user.setUsername(username);
        user.setEmail(username + "@example.test");
        user.setImageUrl(GOOGLE_PICTURE);
        user.setPictureSource(PictureSource.PROVIDER);
        user.setReadyMadePicture(FIRST_READY_MADE_PICTURE);
        user.setAuthProvider(AuthProvider.GOOGLE);
        user.setRole(Role.USER);
        user.setEmailVerified(true);
        return userRepository.save(user);
    }

    private Group persistGroup(User... users) {
        Group group = new Group();
        group.setInviteCode(UUID.randomUUID().toString());
        group.setJoinCode(UUID.randomUUID().toString().substring(0, 4));
        group.setStatus(GroupStatus.LOCKED);
        group.setDjMode(DjMode.ROTATING);
        group.setWinConditionCardCount(WIN_CONDITION_CARD_COUNT);
        group.setCreatedAt(Instant.now());
        for (User user : users) {
            Member member = new Member();
            member.setUser(user);
            member.setDisplayName(user.getUsername());
            member.setAvatarUrl(user.getImageUrl());
            member.setConnected(true);
            member.setJoinedAt(Instant.now());
            group.addMember(member);
        }
        return groupRepository.save(group);
    }

    private GameSession persistSession(Group group, User... users) {
        GameSession session = new GameSession();
        session.setGroupId(group.getId());
        session.setStatus(SessionStatus.IN_PROGRESS);
        session.setDjMode(DjMode.ROTATING);
        session.setWinConditionCardCount(WIN_CONDITION_CARD_COUNT);
        session.setCreatedAt(Instant.now());
        for (User user : users) {
            Player player = new Player();
            player.setUser(user);
            player.setDisplayName(user.getUsername());
            player.setAvatarUrl(user.getImageUrl());
            player.setTurnOrder(session.getPlayers().size());
            player.setStatus(PlayerStatus.ACTIVE);
            player.setConnected(true);
            session.addPlayer(player);
        }
        return gameSessionRepository.save(session);
    }
}
