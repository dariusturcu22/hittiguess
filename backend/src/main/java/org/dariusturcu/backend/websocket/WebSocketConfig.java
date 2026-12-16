package org.dariusturcu.backend.websocket;

import org.springframework.context.annotation.Configuration;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Lazy;
import org.springframework.messaging.simp.config.ChannelRegistration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.web.socket.config.annotation.EnableWebSocketMessageBroker;
import org.springframework.web.socket.config.annotation.StompEndpointRegistry;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketTransportRegistration;

import java.time.Duration;
import java.util.List;
import java.util.concurrent.ThreadPoolExecutor;

// STOMP-over-WebSocket config: "/queue" must be a broker prefix for per-user routing,
// and allowed origins must match SecurityConfig for handshake Origin checks.
@Configuration
@EnableWebSocketMessageBroker
public class WebSocketConfig implements WebSocketMessageBrokerConfigurer {

    private static final String STOMP_ENDPOINT = "/ws";
    private static final String APPLICATION_DESTINATION_PREFIX = "/app";
    private static final String BROADCAST_DESTINATION_PREFIX = "/topic";
    private static final String USER_QUEUE_DESTINATION_PREFIX = "/queue";
    // Matches the browser's default 10-second heartbeat so dead sockets trigger disconnect handling.
    private static final long HEARTBEAT_INTERVAL_MILLISECONDS = 10_000;
    // Idle threads of the inbound pool stop after this many seconds.
    private static final int INBOUND_KEEP_ALIVE_SECONDS = 60;
    private static final String INBOUND_THREAD_NAME_PREFIX = "clientInboundChannel-";
    private final StompAuthenticationChannelInterceptor stompAuthenticationChannelInterceptor;
    private final StompSubscriptionAuthorizationInterceptor stompSubscriptionAuthorizationInterceptor;
    private final JwtCookieHandshakeInterceptor jwtCookieHandshakeInterceptor;
    private final List<String> allowedFrontendOrigins;
    private final TaskScheduler messageBrokerTaskScheduler;
    private final UserSocketCloser userSocketCloser;
    private final int inboundPoolSize;
    private final int inboundQueueCapacity;
    private final int messageSizeLimitBytes;
    private final int sendBufferSizeLimitBytes;
    private final Duration sendTimeLimit;

    public WebSocketConfig(
            StompAuthenticationChannelInterceptor stompAuthenticationChannelInterceptor,
            StompSubscriptionAuthorizationInterceptor stompSubscriptionAuthorizationInterceptor,
            JwtCookieHandshakeInterceptor jwtCookieHandshakeInterceptor,
            @Value("${frontend.allowed-origins}") List<String> allowedFrontendOrigins,
            @Lazy @Qualifier("messageBrokerTaskScheduler") TaskScheduler messageBrokerTaskScheduler,
            UserSocketCloser userSocketCloser,
            @Value("${websocket.inbound.pool-size}") int inboundPoolSize,
            @Value("${websocket.inbound.queue-capacity}") int inboundQueueCapacity,
            @Value("${websocket.transport.message-size-limit-bytes}") int messageSizeLimitBytes,
            @Value("${websocket.transport.send-buffer-size-limit-bytes}") int sendBufferSizeLimitBytes,
            @Value("${websocket.transport.send-time-limit}") Duration sendTimeLimit
    ) {
        this.stompAuthenticationChannelInterceptor = stompAuthenticationChannelInterceptor;
        this.stompSubscriptionAuthorizationInterceptor = stompSubscriptionAuthorizationInterceptor;
        this.jwtCookieHandshakeInterceptor = jwtCookieHandshakeInterceptor;
        this.allowedFrontendOrigins = allowedFrontendOrigins;
        this.messageBrokerTaskScheduler = messageBrokerTaskScheduler;
        this.userSocketCloser = userSocketCloser;
        this.inboundPoolSize = inboundPoolSize;
        this.inboundQueueCapacity = inboundQueueCapacity;
        this.messageSizeLimitBytes = messageSizeLimitBytes;
        this.sendBufferSizeLimitBytes = sendBufferSizeLimitBytes;
        this.sendTimeLimit = sendTimeLimit;
    }

    @Override
    public void configureWebSocketTransport(WebSocketTransportRegistration registration) {
        registration.addDecoratorFactory(userSocketCloser);
        registration.setMessageSizeLimit(messageSizeLimitBytes)
                .setSendBufferSizeLimit(sendBufferSizeLimitBytes)
                .setSendTimeLimit(Math.toIntExact(sendTimeLimit.toMillis()));
    }

    @Override
    public void registerStompEndpoints(StompEndpointRegistry registry) {
        registry.addEndpoint(STOMP_ENDPOINT)
                .addInterceptors(jwtCookieHandshakeInterceptor)
                .setAllowedOriginPatterns(allowedFrontendOrigins.toArray(new String[0]));
    }

    @Override
    public void configureMessageBroker(MessageBrokerRegistry registry) {
        registry.setApplicationDestinationPrefixes(APPLICATION_DESTINATION_PREFIX);
        registry.enableSimpleBroker(BROADCAST_DESTINATION_PREFIX, USER_QUEUE_DESTINATION_PREFIX)
                .setHeartbeatValue(new long[]{HEARTBEAT_INTERVAL_MILLISECONDS, HEARTBEAT_INTERVAL_MILLISECONDS})
                .setTaskScheduler(messageBrokerTaskScheduler);
    }

    @Override
    public void configureClientInboundChannel(ChannelRegistration registration) {
        registration.interceptors(stompAuthenticationChannelInterceptor, stompSubscriptionAuthorizationInterceptor);
        registration.taskExecutor(createInboundExecutor())
                .corePoolSize(inboundPoolSize)
                .maxPoolSize(inboundPoolSize)
                .queueCapacity(inboundQueueCapacity)
                .keepAliveSeconds(INBOUND_KEEP_ALIVE_SECONDS);
    }

    // Game actions wait on the database, so the pool is larger than the CPU count. A full queue makes the
    // receiving thread run the action itself, which slows that socket down and never drops an action.
    ThreadPoolTaskExecutor createInboundExecutor() {
        ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
        executor.setThreadNamePrefix(INBOUND_THREAD_NAME_PREFIX);
        executor.setAllowCoreThreadTimeOut(true);
        executor.setRejectedExecutionHandler(new ThreadPoolExecutor.CallerRunsPolicy());
        return executor;
    }
}
