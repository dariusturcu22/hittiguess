package org.dariusturcu.backend.websocket;

import org.dariusturcu.backend.model.group.AudioCheckStatus;
import org.dariusturcu.backend.model.group.DjMode;
import org.dariusturcu.backend.model.group.Group;
import org.dariusturcu.backend.model.group.GroupDetailDTO;
import org.dariusturcu.backend.model.group.GroupStatus;
import org.dariusturcu.backend.model.group.Member;
import org.dariusturcu.backend.model.group.MemberDTO;
import org.dariusturcu.backend.model.group.MemberIdentityConstraints;
import org.dariusturcu.backend.model.group.SendChatMessageRequest;
import org.dariusturcu.backend.model.playlist.PlaylistSummaryDTO;
import org.dariusturcu.backend.model.session.BetDTO;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.GameSessionDTO;
import org.dariusturcu.backend.model.session.PlaceBetRequest;
import org.dariusturcu.backend.model.session.PlaceCardRequest;
import org.dariusturcu.backend.model.session.PlacementPreviewPhase;
import org.dariusturcu.backend.model.session.PlacementPreviewRequest;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.PlayerCardDTO;
import org.dariusturcu.backend.model.session.PlayerDTO;
import org.dariusturcu.backend.model.session.PlayerStatus;
import org.dariusturcu.backend.model.session.Round;
import org.dariusturcu.backend.model.session.RoundDTO;
import org.dariusturcu.backend.model.session.RoundStatus;
import org.dariusturcu.backend.model.session.SessionStatus;
import org.dariusturcu.backend.model.session.TitleArtistGuessRequest;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.user.AuthProvider;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.model.voice.VoiceSignalRequest;
import org.dariusturcu.backend.model.voice.VoiceSignalType;
import org.dariusturcu.backend.repository.ChatMessageRepository;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.dariusturcu.backend.repository.GroupRepository;
import org.dariusturcu.backend.repository.GuessRepository;
import org.dariusturcu.backend.repository.RoundRepository;
import org.dariusturcu.backend.repository.SongRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.util.JwtUtil;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.MessageHandler;
import org.springframework.messaging.simp.SimpMessageHeaderAccessor;
import org.springframework.messaging.simp.SimpMessageType;
import org.springframework.messaging.simp.annotation.support.SimpAnnotationMethodMessageHandler;
import org.springframework.messaging.simp.broker.SimpleBrokerMessageHandler;
import org.springframework.messaging.simp.user.UserDestinationMessageHandler;
import org.springframework.messaging.support.ExecutorChannelInterceptor;
import org.springframework.messaging.support.ExecutorSubscribableChannel;
import org.springframework.messaging.support.MessageBuilder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import tools.jackson.databind.ObjectMapper;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.net.http.WebSocketHandshakeException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Queue;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;
import java.util.stream.LongStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Drives the /ws endpoint of a running server with a raw STOMP client. */
@Testcontainers
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class WebSocketSecurityIntegrationTest {

    private static final String FRONTEND_URL = "http://localhost:3000";
    private static final String FOREIGN_ORIGIN = "https://foreign.example.test";
    private static final String SIGNING_SECRET = "websocket-test-signing-secret-of-sufficient-length";
    private static final Duration ASSERTION_TIMEOUT = Duration.ofSeconds(10);
    private static final Duration POLL_INTERVAL = Duration.ofMillis(20);
    private static final Duration QUIET_PERIOD = Duration.ofMillis(500);
    private static final int UNAUTHORIZED = 401;
    private static final int FORBIDDEN = 403;
    private static final int PROTOCOL_ERROR_CLOSE_STATUS = 1002;
    private static final int WIN_CONDITION_CARD_COUNT = 5;
    // The longest win condition a group can choose.
    // The card target of a full room.
    private static final int LONGEST_TIMELINE_CARD_COUNT = 15;
    private static final int LONGEST_TEXT_LENGTH = 255;
    // Takes three bytes in UTF-8, the widest case for ordinary song metadata.
    private static final String WIDE_CHARACTER = "歌";
    private static final int SNAPSHOT_PLAYLIST_COUNT = 50;
    private static final int REQUIRED_SEND_BUFFER_HEADROOM = 3;
    private static final String CHAT_TEXT_FROM_OUTSIDER = "outsider-chat";
    private static final String CHAT_TEXT_FROM_MEMBER = "member-chat";
    private static final String SIGNAL_TEXT_FROM_OUTSIDER = "outsider-signal";
    private static final String SIGNAL_TEXT_FROM_MEMBER = "member-signal";

    private static final PlacementPreviewRequest PREVIEW_OF_FIRST_POSITION =
            new PlacementPreviewRequest(0, null, null, PlacementPreviewPhase.DRAGGING);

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
        registry.add("jwt.secret", () -> SIGNING_SECRET);
        registry.add("ai.service.internal-api-key", () -> "websocket-test-internal-api-key");
        registry.add("spring.security.oauth2.client.registration.google.client-id", () -> "websocket-test-client");
        registry.add("spring.security.oauth2.client.registration.google.client-secret", () -> "websocket-test-secret");
        registry.add("app.oauth2.redirect-uri", () -> FRONTEND_URL + "/oauth2/redirect");
        registry.add("frontend.url", () -> FRONTEND_URL);
        registry.add("frontend.allowed-origins", () -> FRONTEND_URL);
        registry.add("management.server.port", () -> 0);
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

    @LocalServerPort
    private int serverPort;
    @Value("${websocket.transport.message-size-limit-bytes}")
    private int messageSizeLimitBytes;
    @Value("${websocket.transport.send-buffer-size-limit-bytes}")
    private int sendBufferSizeLimitBytes;

    @Autowired
    private UserRepository userRepository;
    @Autowired
    private GroupRepository groupRepository;
    @Autowired
    private GameSessionRepository gameSessionRepository;
    @Autowired
    private RoundRepository roundRepository;
    @Autowired
    private SongRepository songRepository;
    @Autowired
    private ChatMessageRepository chatMessageRepository;
    @Autowired
    private GuessRepository guessRepository;
    @Autowired
    private JwtUtil jwtUtil;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private ApplicationEventPublisher applicationEventPublisher;
    @Autowired
    @Qualifier("clientInboundChannel")
    private ExecutorSubscribableChannel clientInboundChannel;
    @Autowired
    private SimpleBrokerMessageHandler simpleBrokerMessageHandler;

    private final HttpClient httpClient = HttpClient.newHttpClient();
    private final List<StompConnection> openConnections = new ArrayList<>();
    private final Queue<HandledFrame> handledFrames = new ConcurrentLinkedQueue<>();

    private record HandledFrame(SimpMessageType type, String destination, Class<?> handlerType) {
    }

    private final ExecutorChannelInterceptor handledFrameRecorder = new ExecutorChannelInterceptor() {
        @Override
        public void afterMessageHandled(Message<?> message, MessageChannel channel, MessageHandler handler, Exception exception) {
            handledFrames.add(new HandledFrame(
                    SimpMessageHeaderAccessor.getMessageType(message.getHeaders()),
                    SimpMessageHeaderAccessor.getDestination(message.getHeaders()),
                    handler.getClass()));
        }
    };

    // A group of two members with a running session whose first player is on turn.
    private record Table(User activeUser, User djUser, Group group, GameSession session) {
    }

    @BeforeEach
    void recordHandledFrames() {
        clientInboundChannel.addInterceptor(handledFrameRecorder);
    }

    @AfterEach
    void closeConnections() {
        openConnections.forEach(StompConnection::abort);
        openConnections.clear();
        clientInboundChannel.removeInterceptor(handledFrameRecorder);
        handledFrames.clear();
    }

    private final class StompConnection implements WebSocket.Listener {
        private final BlockingQueue<String> frames = new LinkedBlockingQueue<>();
        private final CompletableFuture<Integer> closeStatus = new CompletableFuture<>();
        private final StringBuilder partialFrame = new StringBuilder();
        private WebSocket socket;

        @Override
        public CompletionStage<?> onText(WebSocket webSocket, CharSequence data, boolean last) {
            partialFrame.append(data);
            if (last) {
                frames.add(partialFrame.toString());
                partialFrame.setLength(0);
            }
            webSocket.request(1);
            return null;
        }

        @Override
        public CompletionStage<?> onClose(WebSocket webSocket, int statusCode, String reason) {
            closeStatus.complete(statusCode);
            return null;
        }

        @Override
        public void onError(WebSocket webSocket, Throwable error) {
            closeStatus.completeExceptionally(error);
        }

        void sendText(String text) {
            socket.sendText(text, true).join();
        }

        void subscribe(String destination) throws InterruptedException {
            long handledBefore = handledSubscriptions(destination);
            sendText("SUBSCRIBE\nid:" + UUID.randomUUID() + "\ndestination:" + destination + "\n\n\0");
            awaitUntil(() -> handledSubscriptions(destination) > handledBefore);
        }

        void send(String destination, Object body) {
            sendText(sendFrame(destination, objectMapper.writeValueAsString(body)));
        }

        String nextFrame() throws InterruptedException {
            String frame = frames.poll(ASSERTION_TIMEOUT.toMillis(), TimeUnit.MILLISECONDS);
            assertThat(frame).as("a STOMP frame within %s", ASSERTION_TIMEOUT).isNotNull();
            return frame;
        }

        List<String> nextFrames(int count) throws InterruptedException {
            List<String> received = new ArrayList<>();
            while (received.size() < count) {
                received.add(nextFrame());
            }
            return received;
        }

        void assertNoFurtherFrame() throws InterruptedException {
            assertThat(frames.poll(QUIET_PERIOD.toMillis(), TimeUnit.MILLISECONDS)).isNull();
        }

        int awaitClose() throws Exception {
            return closeStatus.get(ASSERTION_TIMEOUT.toMillis(), TimeUnit.MILLISECONDS);
        }

        void abort() {
            socket.abort();
        }
    }

    private static String sendFrame(String destination, String body) {
        return "SEND\ndestination:" + destination + "\ncontent-type:application/json\n\n" + body + "\0";
    }

    private long handledSubscriptions(String destination) {
        Class<?> expectedHandler = destination.startsWith("/user/")
                ? UserDestinationMessageHandler.class
                : SimpleBrokerMessageHandler.class;
        return handledFrames.stream()
                .filter(frame -> frame.type() == SimpMessageType.SUBSCRIBE)
                .filter(frame -> destination.equals(frame.destination()) && frame.handlerType() == expectedHandler)
                .count();
    }

    private long handledApplicationMessages() {
        return handledFrames.stream()
                .filter(frame -> frame.type() == SimpMessageType.MESSAGE)
                .filter(frame -> SimpAnnotationMethodMessageHandler.class.isAssignableFrom(frame.handlerType()))
                .filter(frame -> frame.destination().startsWith("/app/"))
                .count();
    }

    private WebSocket openSocket(String origin, String accessToken, WebSocket.Listener listener) {
        WebSocket.Builder builder = httpClient.newWebSocketBuilder().header("Origin", origin);
        if (accessToken != null) {
            builder.header("Cookie", "access_token=" + accessToken);
        }
        return builder.buildAsync(URI.create("ws://127.0.0.1:" + serverPort + "/ws"), listener).join();
    }

    private int refusedHandshakeStatus(String origin, String accessToken) {
        try {
            openSocket(origin, accessToken, new StompConnection()).abort();
        } catch (CompletionException exception) {
            assertThat(exception.getCause()).isInstanceOf(WebSocketHandshakeException.class);
            return ((WebSocketHandshakeException) exception.getCause()).getResponse().statusCode();
        }
        throw new AssertionError("The handshake was accepted");
    }

    private StompConnection connect(User user) throws InterruptedException {
        StompConnection connection = new StompConnection();
        connection.socket = openSocket(FRONTEND_URL, jwtUtil.generateToken(user), connection);
        openConnections.add(connection);
        connection.sendText("CONNECT\naccept-version:1.2\nhost:localhost\nheart-beat:0,0\n\n\0");
        assertThat(connection.nextFrame()).startsWith("CONNECTED");
        return connection;
    }

    private User persistUser() {
        User user = new User();
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        user.setUsername("socket-" + suffix);
        user.setEmail("socket-" + suffix + "@example.test");
        user.setAuthProvider(AuthProvider.LOCAL);
        user.setRole(Role.USER);
        user.setEmailVerified(true);
        return userRepository.save(user);
    }

    private Table persistTable() {
        User activeUser = persistUser();
        User djUser = persistUser();

        Group group = new Group();
        group.setInviteCode(UUID.randomUUID().toString());
        group.setJoinCode(UUID.randomUUID().toString().substring(0, 4));
        group.setStatus(GroupStatus.LOCKED);
        group.setDjMode(DjMode.ROTATING);
        group.setWinConditionCardCount(WIN_CONDITION_CARD_COUNT);
        group.setCreatedAt(Instant.now());
        group.addMember(member(activeUser));
        group.addMember(member(djUser));
        Group savedGroup = groupRepository.save(group);

        GameSession session = new GameSession();
        session.setGroupId(savedGroup.getId());
        session.setStatus(SessionStatus.IN_PROGRESS);
        session.setDjMode(DjMode.ROTATING);
        session.setWinConditionCardCount(WIN_CONDITION_CARD_COUNT);
        session.setCurrentRoundNumber(1);
        session.setCurrentGameRoundNumber(1);
        session.setCreatedAt(Instant.now());
        session.addPlayer(player(activeUser, 0));
        session.addPlayer(player(djUser, 1));
        GameSession savedSession = gameSessionRepository.save(session);

        Song song = new Song();
        song.setTitle("Socket Song");
        song.setReleaseYear(1999);
        song.setYoutubeId(UUID.randomUUID().toString().substring(0, 11));
        Song savedSong = songRepository.save(song);

        Player activePlayer = playerOf(savedSession, activeUser);
        Round round = new Round();
        round.setSession(savedSession);
        round.setRoundNumber(1);
        round.setGameRoundNumber(1);
        round.setActivePlayer(activePlayer);
        round.setDjPlayer(playerOf(savedSession, djUser));
        round.setSong(savedSong);
        round.setStatus(RoundStatus.AWAITING_PLACEMENT);
        round.setPlacementEndsAt(Instant.now().plus(Duration.ofHours(1)));
        roundRepository.save(round);
        return new Table(activeUser, djUser, savedGroup, savedSession);
    }

    private static Member member(User user) {
        Member member = new Member();
        member.setUser(user);
        member.setDisplayName(user.getUsername());
        member.setConnected(true);
        member.setJoinedAt(Instant.now());
        return member;
    }

    private static Player player(User user, int turnOrder) {
        Player player = new Player();
        player.setUser(user);
        player.setDisplayName(user.getUsername());
        player.setTurnOrder(turnOrder);
        player.setStatus(PlayerStatus.ACTIVE);
        player.setConnected(true);
        return player;
    }

    private static Player playerOf(GameSession session, User user) {
        return session.getPlayers().stream()
                .filter(player -> player.getUser().getId().equals(user.getId()))
                .findFirst()
                .orElseThrow();
    }

    private static VoiceSignalRequest signal(User target, String payload) {
        return new VoiceSignalRequest(VoiceSignalType.OFFER, target.getId(), payload);
    }

    private void awaitUntil(BooleanSupplier condition) throws InterruptedException {
        Instant deadline = Instant.now().plus(ASSERTION_TIMEOUT);
        while (!condition.getAsBoolean()) {
            if (Instant.now().isAfter(deadline)) {
                throw new AssertionError("Condition was not met within " + ASSERTION_TIMEOUT);
            }
            Thread.sleep(POLL_INTERVAL.toMillis());
        }
    }

    private boolean hasSubscribers(String destination) {
        SimpMessageHeaderAccessor accessor = SimpMessageHeaderAccessor.create(SimpMessageType.MESSAGE);
        accessor.setDestination(destination);
        accessor.setLeaveMutable(true);
        Message<byte[]> probe = MessageBuilder.createMessage(new byte[0], accessor.getMessageHeaders());
        return !simpleBrokerMessageHandler.getSubscriptionRegistry().findSubscriptions(probe).isEmpty();
    }

    @Test
    void theHandshakeRefusesAConnectionWithoutAValidLogin() {
        assertThat(refusedHandshakeStatus(FRONTEND_URL, null)).isEqualTo(UNAUTHORIZED);
        assertThat(refusedHandshakeStatus(FRONTEND_URL, "not-a-token")).isEqualTo(UNAUTHORIZED);
    }

    @Test
    void theHandshakeRefusesAForeignOriginEvenWithAValidLogin() {
        String accessToken = jwtUtil.generateToken(persistUser());

        assertThat(refusedHandshakeStatus(FOREIGN_ORIGIN, accessToken)).isEqualTo(FORBIDDEN);
    }

    @Test
    void aConnectionCheckIsAnsweredOnTheSameSocketOnly() throws Exception {
        StompConnection connection = connect(persistUser());
        StompConnection otherConnection = connect(persistUser());

        connection.sendText("SUBSCRIBE\nid:check\ndestination:/app/connection-check\n\n\0");

        assertThat(connection.nextFrame()).startsWith("MESSAGE").contains("subscription:check").contains("alive");
        otherConnection.assertNoFurtherFrame();
    }

    @Test
    void aNonMemberCannotSubscribeToAnotherGroupOrSession() throws Exception {
        Table table = persistTable();
        Table otherTable = persistTable();
        Long groupId = table.group().getId();
        Long sessionId = table.session().getId();

        for (String destination : List.of(
                GroupDestinations.membershipTopic(groupId),
                GroupDestinations.settingsTopic(groupId),
                GroupDestinations.chatTopic(groupId),
                GroupDestinations.voiceTopic(groupId),
                SessionDestinations.roundTopic(sessionId),
                SessionDestinations.endedTopic(sessionId))) {
            StompConnection outsider = connect(otherTable.activeUser());

            outsider.sendText("SUBSCRIBE\nid:refused\ndestination:" + destination + "\n\n\0");

            assertThat(outsider.nextFrame()).as(destination).startsWith("ERROR");
            outsider.awaitClose();
            assertThat(hasSubscribers(destination)).as(destination).isFalse();
        }
    }

    @Test
    void aNonMemberCannotSendToAnotherGroupOrSession() throws Exception {
        Table table = persistTable();
        Table otherTable = persistTable();
        Long groupId = table.group().getId();
        Long sessionId = table.session().getId();
        User target = table.activeUser();

        StompConnection activePlayer = connect(target);
        activePlayer.subscribe(GroupDestinations.chatTopic(groupId));
        activePlayer.subscribe(SessionDestinations.roundTopic(sessionId));
        activePlayer.subscribe("/user" + GroupDestinations.voiceSignalQueue(groupId));
        activePlayer.subscribe("/user" + SessionDestinations.songSignalQueue(sessionId));
        StompConnection outsider = connect(otherTable.activeUser());
        outsider.subscribe("/user" + SessionDestinations.actionErrorQueue(sessionId));

        List<Runnable> outsiderSends = List.of(
                () -> outsider.send(GroupDestinations.chatDestination(groupId), new SendChatMessageRequest(CHAT_TEXT_FROM_OUTSIDER)),
                () -> outsider.send(GroupDestinations.voiceSignalDestination(groupId), signal(target, SIGNAL_TEXT_FROM_OUTSIDER)),
                () -> outsider.send(SessionDestinations.songSignalDestination(sessionId), signal(target, SIGNAL_TEXT_FROM_OUTSIDER)),
                () -> outsider.send(SessionDestinations.previewDestination(sessionId), PREVIEW_OF_FIRST_POSITION),
                () -> outsider.send(SessionDestinations.placeDestination(sessionId), new PlaceCardRequest(0)),
                () -> outsider.send(SessionDestinations.guessDestination(sessionId), new TitleArtistGuessRequest(CHAT_TEXT_FROM_OUTSIDER, null)),
                () -> outsider.send(SessionDestinations.betDestination(sessionId), new PlaceBetRequest(0)),
                () -> outsider.send(SessionDestinations.skipBettingDestination(sessionId), ""));
        outsiderSends.forEach(Runnable::run);
        awaitUntil(() -> handledApplicationMessages() == outsiderSends.size());

        assertThat(outsider.nextFrames(4))
                .allSatisfy(frame -> assertThat(frame).contains("This user is not a player in this session"));
        activePlayer.assertNoFurtherFrame();
        assertThat(chatMessageRepository.countByGroupId(groupId)).isZero();
        assertThat(guessRepository.count()).isZero();
        assertThat(roundRepository.findTopBySessionOrderByRoundNumberDesc(table.session()))
                .get()
                .extracting(Round::getStatus)
                .isEqualTo(RoundStatus.AWAITING_PLACEMENT);

        // The same destinations deliver for members, so the silence above is a refusal.
        StompConnection dj = connect(table.djUser());
        dj.send(GroupDestinations.chatDestination(groupId), new SendChatMessageRequest(CHAT_TEXT_FROM_MEMBER));
        dj.send(GroupDestinations.voiceSignalDestination(groupId), signal(target, SIGNAL_TEXT_FROM_MEMBER));
        dj.send(SessionDestinations.songSignalDestination(sessionId), signal(target, SIGNAL_TEXT_FROM_MEMBER));
        activePlayer.send(SessionDestinations.previewDestination(sessionId), PREVIEW_OF_FIRST_POSITION);

        assertThat(activePlayer.nextFrames(4))
                .noneSatisfy(frame -> assertThat(frame).containsAnyOf(CHAT_TEXT_FROM_OUTSIDER, SIGNAL_TEXT_FROM_OUTSIDER))
                .anySatisfy(frame -> assertThat(frame).contains(CHAT_TEXT_FROM_MEMBER))
                .anySatisfy(frame -> assertThat(frame).contains(SessionEventType.PLACEMENT_PREVIEW.name()));
    }

    @Test
    void aClientCannotSendStraightToAnotherGroupsTopic() throws Exception {
        Table table = persistTable();
        StompConnection outsider = connect(persistUser());

        outsider.send(GroupDestinations.chatTopic(table.group().getId()), new SendChatMessageRequest(CHAT_TEXT_FROM_OUTSIDER));

        assertThat(outsider.nextFrame()).startsWith("ERROR");
    }

    @Test
    void anInboundFrameOfExactlyTheSizeLimitIsAccepted() throws Exception {
        Table table = persistTable();
        Long groupId = table.group().getId();
        StompConnection target = connect(table.activeUser());
        target.subscribe("/user" + GroupDestinations.voiceSignalQueue(groupId));
        StompConnection sender = connect(table.djUser());
        String payload = "a".repeat(messageSizeLimitBytes - signalFrameLength(groupId, table.activeUser(), ""));
        assertThat(signalFrameLength(groupId, table.activeUser(), payload)).isEqualTo(messageSizeLimitBytes);

        sender.send(GroupDestinations.voiceSignalDestination(groupId), signal(table.activeUser(), payload));

        assertThat(target.nextFrame()).contains(payload);
    }

    @Test
    void anInboundFrameOverTheSizeLimitClosesTheSocket() throws Exception {
        Table table = persistTable();
        Long groupId = table.group().getId();
        StompConnection sender = connect(table.djUser());
        String payload = "a".repeat(messageSizeLimitBytes - signalFrameLength(groupId, table.activeUser(), "") + 1);

        sender.send(GroupDestinations.voiceSignalDestination(groupId), signal(table.activeUser(), payload));

        assertThat(sender.nextFrame()).startsWith("ERROR");
        assertThat(sender.awaitClose()).isEqualTo(PROTOCOL_ERROR_CLOSE_STATUS);
    }

    @Test
    void anInboundStompMessageSplitOverSeveralFramesIsHeldToTheSameLimit() throws Exception {
        Table table = persistTable();
        StompConnection sender = connect(table.djUser());
        String frame = sendFrame(
                GroupDestinations.voiceSignalDestination(table.group().getId()), "a".repeat(messageSizeLimitBytes));
        int splitAt = frame.length() / 2;

        sender.sendText(frame.substring(0, splitAt));
        sender.sendText(frame.substring(splitAt));

        assertThat(sender.nextFrame()).startsWith("ERROR");
        assertThat(sender.awaitClose()).isEqualTo(PROTOCOL_ERROR_CLOSE_STATUS);
    }

    private int signalFrameLength(Long groupId, User target, String payload) {
        return sendFrame(
                GroupDestinations.voiceSignalDestination(groupId),
                objectMapper.writeValueAsString(signal(target, payload)))
                .getBytes(StandardCharsets.UTF_8).length;
    }

    @Test
    void theLargestSessionAndGroupSnapshotsArriveWholeWithinTheSendBuffer() throws Exception {
        Table table = persistTable();
        Long groupId = table.group().getId();
        Long sessionId = table.session().getId();
        StompConnection player = connect(table.activeUser());
        player.subscribe(SessionDestinations.roundTopic(sessionId));
        player.subscribe(GroupDestinations.settingsTopic(groupId));
        SessionBroadcastEvent sessionEvent = largestSessionEvent(sessionId, groupId);
        GroupBroadcastEvent groupEvent = largestGroupEvent(groupId);

        applicationEventPublisher.publishEvent(sessionEvent);
        assertArrivesWhole(player.nextFrame(), sessionEvent);
        applicationEventPublisher.publishEvent(groupEvent);
        assertArrivesWhole(player.nextFrame(), groupEvent);
    }

    private void assertArrivesWhole(String frame, Object event) {
        String expectedBody = objectMapper.writeValueAsString(event);
        assertThat(frame).startsWith("MESSAGE").endsWith(expectedBody + "\0");
        assertThat((long) expectedBody.getBytes(StandardCharsets.UTF_8).length * REQUIRED_SEND_BUFFER_HEADROOM)
                .isLessThanOrEqualTo(sendBufferSizeLimitBytes);
    }

    private static SessionBroadcastEvent largestSessionEvent(Long sessionId, Long groupId) {
        String longestText = WIDE_CHARACTER.repeat(LONGEST_TEXT_LENGTH);
        List<PlayerCardDTO> timeline = LongStream.range(0, LONGEST_TIMELINE_CARD_COUNT)
                .mapToObj(position -> new PlayerCardDTO(
                        Long.MAX_VALUE, longestText, longestText, 1999, "cba6f7", (int) position))
                .toList();
        List<PlayerDTO> players = LongStream.range(0, Group.MAX_ROOM_MEMBERS)
                .mapToObj(index -> new PlayerDTO(
                        index, index, longestText, longestText, (int) index, Integer.MAX_VALUE, PlayerStatus.ACTIVE,
                        true, true, AudioCheckStatus.CANNOT_SHARE, Integer.MAX_VALUE, Integer.MAX_VALUE, timeline))
                .toList();
        List<Long> playerIds = players.stream().map(PlayerDTO::id).toList();
        List<BetDTO> bets = playerIds.stream().map(playerId -> new BetDTO(playerId, playerId.intValue())).toList();
        Instant now = Instant.now();
        RoundDTO round = new RoundDTO(1L, 1, 1, 0L, 1L, RoundStatus.SCORED, 0, false, bets, playerIds,
                longestText, longestText, 1999, "cba6f7", now, now, now, now, now);
        GameSessionDTO session = new GameSessionDTO(sessionId, groupId, SessionStatus.IN_PROGRESS, DjMode.ROTATING,
                LONGEST_TIMELINE_CARD_COUNT, 1, players, round, now, playerIds, playerIds, null);
        return new SessionBroadcastEvent(SessionEventType.REVEAL_TRIGGERED, sessionId, round, session);
    }

    private static GroupBroadcastEvent largestGroupEvent(Long groupId) {
        String longestText = WIDE_CHARACTER.repeat(LONGEST_TEXT_LENGTH);
        String longestAvatarUrl = "a".repeat(MemberIdentityConstraints.AVATAR_URL_MAX_LENGTH);
        List<PlaylistSummaryDTO> playlists = LongStream.range(0, SNAPSHOT_PLAYLIST_COUNT)
                .mapToObj(index -> new PlaylistSummaryDTO(index, longestText, "cba6f7", Integer.MAX_VALUE,
                        List.of("aaaaaaaaaaa", "bbbbbbbbbbb", "ccccccccccc", "ddddddddddd"), false))
                .toList();
        List<MemberDTO> members = LongStream.range(0, Group.MAX_ROOM_MEMBERS)
                .mapToObj(index -> new MemberDTO(index, index, longestText, longestAvatarUrl, false, true, true,
                        Instant.now(), AudioCheckStatus.CANNOT_SHARE))
                .toList();
        GroupDetailDTO group = new GroupDetailDTO(groupId, UUID.randomUUID().toString(), "ABCD", GroupStatus.OPEN,
                DjMode.ROTATING, null, LONGEST_TIMELINE_CARD_COUNT, playlists, members, Instant.now(), null, null);
        return new GroupBroadcastEvent(GroupEventType.SETTINGS_CHANGED, group);
    }
}
