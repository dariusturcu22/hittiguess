package org.dariusturcu.backend.observability;

import com.sun.net.httpserver.HttpServer;
import io.sentry.Sentry;
import io.sentry.spring.boot4.SentryAutoConfiguration;
import io.sentry.spring.boot4.SentryLogbackAppenderAutoConfiguration;
import org.dariusturcu.backend.exception.GlobalExceptionHandler;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.ImportAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.zip.GZIPInputStream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Sends one server error through the exception handler to a local stand-in for the Sentry ingest
 * endpoint, with the real SDK, appender and scrubbing callbacks.
 */
@SpringBootTest(classes = SentryReportingIntegrationTest.SentryOnlyConfiguration.class,
        webEnvironment = SpringBootTest.WebEnvironment.NONE)
class SentryReportingIntegrationTest {

    private static final long FLUSH_TIMEOUT_MILLIS = 5_000;
    private static final String RELEASE = "local-verification";

    private static final List<String> RECEIVED_ENVELOPES = new CopyOnWriteArrayList<>();
    private static final HttpServer INGEST = startIngest();

    @Configuration
    @ImportAutoConfiguration({SentryAutoConfiguration.class, SentryLogbackAppenderAutoConfiguration.class})
    @Import(SentryScrubbingConfig.class)
    static class SentryOnlyConfiguration {
    }

    @DynamicPropertySource
    static void sentryProperties(DynamicPropertyRegistry registry) {
        registry.add("sentry.dsn", () -> "http://public@127.0.0.1:" + INGEST.getAddress().getPort() + "/1");
        registry.add("sentry.release", () -> RELEASE);
        registry.add("sentry.environment", () -> "test");
    }

    @AfterAll
    static void stopSentry() {
        Sentry.close();
        INGEST.stop(0);
    }

    @Test
    void anUnhandledServerErrorIsDeliveredWithReleaseAndWithoutPersonalData() {
        new GlobalExceptionHandler().handleRuntimeException(new IllegalStateException(
                "Lookup failed for player@example.com with token=sample-value from 203.0.113.7"));
        Sentry.flush(FLUSH_TIMEOUT_MILLIS);

        assertThat(RECEIVED_ENVELOPES).anySatisfy(envelope -> assertThat(envelope)
                .contains("Lookup failed for [REDACTED]", "\"release\":\"" + RELEASE + "\"",
                        "\"environment\":\"test\""));
        assertThat(RECEIVED_ENVELOPES).noneSatisfy(envelope -> assertThat(envelope)
                .containsAnyOf("player@example.com", "sample-value", "203.0.113.7"));
    }

    private static HttpServer startIngest() {
        try {
            HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            server.createContext("/", exchange -> {
                byte[] body = exchange.getRequestBody().readAllBytes();
                boolean compressed = "gzip".equals(exchange.getRequestHeaders().getFirst("Content-Encoding"));
                try (InputStream content = compressed
                        ? new GZIPInputStream(new ByteArrayInputStream(body))
                        : new ByteArrayInputStream(body)) {
                    RECEIVED_ENVELOPES.add(new String(content.readAllBytes(), StandardCharsets.UTF_8));
                }
                exchange.sendResponseHeaders(200, -1);
                exchange.close();
            });
            server.start();
            return server;
        } catch (IOException startFailure) {
            throw new IllegalStateException("The local ingest stand-in did not start", startFailure);
        }
    }
}
