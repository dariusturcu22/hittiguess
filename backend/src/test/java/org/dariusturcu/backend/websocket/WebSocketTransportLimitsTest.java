package org.dariusturcu.backend.websocket;

import org.junit.jupiter.api.Test;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.web.socket.config.annotation.WebSocketTransportRegistration;

import java.time.Duration;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

class WebSocketTransportLimitsTest {

    private static final int INBOUND_POOL_SIZE = 4;
    private static final int INBOUND_QUEUE_CAPACITY = 8;
    private static final int MESSAGE_SIZE_LIMIT_BYTES = 1024;
    private static final int SEND_BUFFER_SIZE_LIMIT_BYTES = 2048;
    private static final Duration SEND_TIME_LIMIT = Duration.ofSeconds(3);

    static class ExposedRegistration extends WebSocketTransportRegistration {
        Integer messageSizeLimit() {
            return getMessageSizeLimit();
        }

        Integer sendBufferSizeLimit() {
            return getSendBufferSizeLimit();
        }

        Integer sendTimeLimit() {
            return getSendTimeLimit();
        }
    }

    @Test
    void theTransportCarriesTheConfiguredLimits() {
        WebSocketConfig config = new WebSocketConfig(
                mock(StompAuthenticationChannelInterceptor.class),
                mock(StompSubscriptionAuthorizationInterceptor.class),
                mock(JwtCookieHandshakeInterceptor.class),
                List.of("http://localhost:3000"),
                mock(TaskScheduler.class),
                mock(UserSocketCloser.class),
                INBOUND_POOL_SIZE,
                INBOUND_QUEUE_CAPACITY,
                MESSAGE_SIZE_LIMIT_BYTES,
                SEND_BUFFER_SIZE_LIMIT_BYTES,
                SEND_TIME_LIMIT);
        ExposedRegistration registration = new ExposedRegistration();

        config.configureWebSocketTransport(registration);

        assertThat(registration.messageSizeLimit()).isEqualTo(MESSAGE_SIZE_LIMIT_BYTES);
        assertThat(registration.sendBufferSizeLimit()).isEqualTo(SEND_BUFFER_SIZE_LIMIT_BYTES);
        assertThat(registration.sendTimeLimit()).isEqualTo(Math.toIntExact(SEND_TIME_LIMIT.toMillis()));
    }
}
