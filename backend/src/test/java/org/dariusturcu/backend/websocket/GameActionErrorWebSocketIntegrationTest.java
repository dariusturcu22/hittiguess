package org.dariusturcu.backend.websocket;

import org.dariusturcu.backend.controller.GameActionController;
import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.model.session.GameActionErrorDTO;
import org.dariusturcu.backend.model.session.PlaceCardRequest;
import org.dariusturcu.backend.model.session.SongSkipReason;
import org.dariusturcu.backend.model.session.TitleArtistGuessRequest;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.MemberRepository;
import org.dariusturcu.backend.repository.PlayerRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.CustomUserDetailsService;
import org.dariusturcu.backend.security.UserPrincipal;
import org.dariusturcu.backend.security.util.JwtUtil;
import org.dariusturcu.backend.service.GameSessionService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.SimpMessageHeaderAccessor;
import org.springframework.messaging.simp.SimpMessageType;
import org.springframework.messaging.simp.broker.SimpleBrokerMessageHandler;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.AbstractSubscribableChannel;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageBuilder;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.util.MultiValueMap;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;
import org.springframework.security.core.Authentication;
import org.springframework.test.context.TestPropertySource;
import org.springframework.web.socket.messaging.SessionConnectedEvent;
import org.springframework.web.socket.messaging.SessionSubscribeEvent;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Queue;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.function.BooleanSupplier;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;

/**
 * Exercises rejected game actions over clientInboundChannel and the real user-destination broker.
 */
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.NONE,
        classes = GameActionErrorWebSocketIntegrationTest.WebSocketTestConfig.class)
@TestPropertySource(properties = "frontend.allowed-origins=http://localhost:3000")
class GameActionErrorWebSocketIntegrationTest {

    private static final Duration ASSERTION_TIMEOUT = Duration.ofSeconds(5);
    private static final Duration POLL_INTERVAL = Duration.ofMillis(50);
    private static final Long SESSION_ID = 1L;
    private static final Long USER_ID = 41L;
    private static final String USERNAME = "action-error-player";
    private static final String SUBSCRIPTION_ID = "sub-0";

    @Configuration
    @Import({
            StompAuthenticationChannelInterceptor.class,
            StompSubscriptionAuthorizationInterceptor.class,
            JwtCookieHandshakeInterceptor.class,
            UserSocketCloser.class,
            WebSocketConfig.class,
            GameActionController.class
    })
    static class WebSocketTestConfig {

        @Bean
        GameSessionService gameSessionService() {
            return Mockito.mock(GameSessionService.class);
        }

        @Bean
        JwtUtil jwtUtil() {
            return Mockito.mock(JwtUtil.class);
        }

        @Bean
        CustomUserDetailsService userDetailsService() {
            return Mockito.mock(CustomUserDetailsService.class);
        }

        @Bean
        UserRepository userRepository() {
            return Mockito.mock(UserRepository.class);
        }

        @Bean
        MemberRepository memberRepository() {
            return Mockito.mock(MemberRepository.class);
        }

        @Bean
        PlayerRepository playerRepository() {
            return Mockito.mock(PlayerRepository.class);
        }

        @Bean
        ObjectMapper objectMapper() {
            return JsonMapper.builder().build();
        }
    }

    @Autowired
    private GameSessionService gameSessionService;
    @Autowired
    private ApplicationEventPublisher applicationEventPublisher;
    @Autowired
    @Qualifier("clientInboundChannel")
    private MessageChannel clientInboundChannel;
    @Autowired
    @Qualifier("clientOutboundChannel")
    private AbstractSubscribableChannel clientOutboundChannel;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private SimpleBrokerMessageHandler simpleBrokerMessageHandler;

    private final Queue<Message<?>> outboundMessages = new ConcurrentLinkedQueue<>();
    private final ChannelInterceptor outboundCapture = new ChannelInterceptor() {
        @Override
        public Message<?> preSend(Message<?> message, MessageChannel channel) {
            outboundMessages.add(message);
            return message;
        }
    };

    @BeforeEach
    void resetMocks() {
        Mockito.reset(gameSessionService);
        outboundMessages.clear();
    }

    @AfterEach
    void tearDown() {
        clientOutboundChannel.removeInterceptor(outboundCapture);
        outboundMessages.clear();
    }

    private Authentication authenticationFor() {
        User user = new User();
        user.setId(USER_ID);
        user.setUsername(USERNAME);
        user.setRole(Role.USER);
        return new UsernamePasswordAuthenticationToken(new UserPrincipal(user), null, null);
    }

    private void connectAndSubscribeToActionErrors(String sessionId, Authentication authentication) throws InterruptedException {
        StompHeaderAccessor inboundConnectAccessor = StompHeaderAccessor.create(StompCommand.CONNECT);
        inboundConnectAccessor.setSessionId(sessionId);
        inboundConnectAccessor.setUser(authentication);
        inboundConnectAccessor.setLeaveMutable(true);
        clientInboundChannel.send(MessageBuilder.createMessage(new byte[0], inboundConnectAccessor.getMessageHeaders()));

        StompHeaderAccessor connectAccessor = StompHeaderAccessor.create(StompCommand.CONNECTED);
        connectAccessor.setSessionId(sessionId);
        connectAccessor.setUser(authentication);
        connectAccessor.setLeaveMutable(true);
        Message<byte[]> connectedMessage = MessageBuilder.createMessage(new byte[0], connectAccessor.getMessageHeaders());
        applicationEventPublisher.publishEvent(new SessionConnectedEvent(this, connectedMessage, authentication));

        StompHeaderAccessor subscribeAccessor = StompHeaderAccessor.create(StompCommand.SUBSCRIBE);
        subscribeAccessor.setSessionId(sessionId);
        subscribeAccessor.setSubscriptionId(SUBSCRIPTION_ID);
        subscribeAccessor.setDestination("/user" + SessionDestinations.actionErrorQueue(SESSION_ID));
        subscribeAccessor.setUser(authentication);
        subscribeAccessor.setLeaveMutable(true);
        Message<byte[]> subscribeMessage = MessageBuilder.createMessage(new byte[0], subscribeAccessor.getMessageHeaders());
        clientInboundChannel.send(subscribeMessage);
        applicationEventPublisher.publishEvent(new SessionSubscribeEvent(this, subscribeMessage, authentication));
        String resolvedDestination = SessionDestinations.actionErrorQueue(SESSION_ID) + "-user" + sessionId;
        awaitUntil(() -> subscribedSessionIds(resolvedDestination).contains(sessionId));
        clientOutboundChannel.addInterceptor(outboundCapture);
    }

    private List<String> subscribedSessionIds(String destination) {
        StompHeaderAccessor accessor = StompHeaderAccessor.create(StompCommand.MESSAGE);
        accessor.setDestination(destination);
        accessor.setLeaveMutable(true);
        Message<byte[]> probe = MessageBuilder.createMessage(new byte[0], accessor.getMessageHeaders());
        MultiValueMap<String, String> subscriptionsBySession =
                simpleBrokerMessageHandler.getSubscriptionRegistry().findSubscriptions(probe);
        return List.copyOf(subscriptionsBySession.keySet());
    }

    private void sendAction(String sessionId, String actionDestination, String payload, Authentication authentication) {
        StompHeaderAccessor accessor = StompHeaderAccessor.create(StompCommand.SEND);
        accessor.setSessionId(sessionId);
        accessor.setDestination("/app/sessions/" + SESSION_ID + "/" + actionDestination);
        accessor.setContentType(org.springframework.util.MimeTypeUtils.APPLICATION_JSON);
        accessor.setUser(authentication);
        accessor.setSessionAttributes(new HashMap<>());
        accessor.setLeaveMutable(true);
        Message<byte[]> message = MessageBuilder.createMessage(payload.getBytes(StandardCharsets.UTF_8), accessor.getMessageHeaders());
        clientInboundChannel.send(message);
    }

    private List<GameActionErrorDTO> actionErrorsFor(String sessionId) {
        return outboundMessages.stream()
                .filter(message -> SimpMessageHeaderAccessor.getMessageType(message.getHeaders()) == SimpMessageType.MESSAGE)
                .filter(message -> sessionId.equals(SimpMessageHeaderAccessor.getSessionId(message.getHeaders())))
                .map(message -> new String((byte[]) message.getPayload(), StandardCharsets.UTF_8))
                .map(payload -> objectMapper.readValue(payload, GameActionErrorDTO.class))
                .toList();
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

    @Test
    void aPausedGameRefusalReachesTheActingPlayer() throws Exception {
        Authentication authentication = authenticationFor();
        String sessionId = "paused-action-session";
        connectAndSubscribeToActionErrors(sessionId, authentication);
        doThrow(new ConflictException("The game is paused until the DJ's audio share works again"))
                .when(gameSessionService).lockInPlacement(eq(SESSION_ID), eq(USER_ID), any(PlaceCardRequest.class));

        sendAction(sessionId, "place", "{\"position\":1}", authentication);
        awaitUntil(() -> !actionErrorsFor(sessionId).isEmpty());

        assertThat(actionErrorsFor(sessionId))
                .containsExactly(new GameActionErrorDTO("place", "The game is paused until the DJ's audio share works again"));
    }

    @Test
    void aTooLateBetRefusalReachesTheActingPlayer() throws Exception {
        Authentication authentication = authenticationFor();
        String sessionId = "late-bet-action-session";
        connectAndSubscribeToActionErrors(sessionId, authentication);
        doThrow(new ConflictException("Betting is not open for this round"))
                .when(gameSessionService).placeBet(eq(SESSION_ID), eq(USER_ID), eq(1));

        sendAction(sessionId, "bet", "{\"position\":1}", authentication);
        awaitUntil(() -> !actionErrorsFor(sessionId).isEmpty());

        assertThat(actionErrorsFor(sessionId))
                .containsExactly(new GameActionErrorDTO("bet", "Betting is not open for this round"));
    }

    @Test
    void anAlreadyGuessedRefusalReachesTheActingPlayer() throws Exception {
        Authentication authentication = authenticationFor();
        String sessionId = "already-guessed-action-session";
        connectAndSubscribeToActionErrors(sessionId, authentication);
        doThrow(new ConflictException("The title was already guessed this round"))
                .when(gameSessionService).submitTitleArtistGuess(eq(SESSION_ID), eq(USER_ID), any(TitleArtistGuessRequest.class));

        sendAction(sessionId, "guess", "{\"guessedArtist\":\"\",\"guessedTitle\":\"Yesterday\"}", authentication);
        awaitUntil(() -> !actionErrorsFor(sessionId).isEmpty());

        assertThat(actionErrorsFor(sessionId))
                .containsExactly(new GameActionErrorDTO("guess", "The title was already guessed this round"));
    }

    @Test
    void aSkipBettingRefusalReachesTheActingPlayer() throws Exception {
        Authentication authentication = authenticationFor();
        String sessionId = "skip-betting-action-session";
        connectAndSubscribeToActionErrors(sessionId, authentication);
        doThrow(new ConflictException("Betting is not open for this round"))
                .when(gameSessionService).skipBetting(SESSION_ID, USER_ID);

        sendAction(sessionId, "skip-betting", "", authentication);
        awaitUntil(() -> !actionErrorsFor(sessionId).isEmpty());

        assertThat(actionErrorsFor(sessionId))
                .containsExactly(new GameActionErrorDTO("skip-betting", "Betting is not open for this round"));
    }
    @Test
    void aSkipSongRefusalReachesTheActingPlayer() throws Exception {
        Authentication authentication = authenticationFor();
        String sessionId = "skip-song-action-session";
        connectAndSubscribeToActionErrors(sessionId, authentication);
        doThrow(new ConflictException("No skips left in this game"))
                .when(gameSessionService).skipSong(SESSION_ID, USER_ID, SongSkipReason.BROKEN_LINK);

        sendAction(sessionId, "skip-song", "{\"reason\":\"BROKEN_LINK\"}", authentication);
        awaitUntil(() -> !actionErrorsFor(sessionId).isEmpty());

        assertThat(actionErrorsFor(sessionId))
                .containsExactly(new GameActionErrorDTO("skip-song", "No skips left in this game"));
    }

}
