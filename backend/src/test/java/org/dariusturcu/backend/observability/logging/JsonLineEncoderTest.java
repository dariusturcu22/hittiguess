package org.dariusturcu.backend.observability.logging;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.LoggerContext;
import ch.qos.logback.classic.spi.LoggingEvent;
import org.dariusturcu.backend.observability.CorrelationIdContext;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

import static org.assertj.core.api.Assertions.assertThat;

class JsonLineEncoderTest {

    private final JsonLineEncoder encoder = new JsonLineEncoder();

    @AfterEach
    void clearMdc() {
        CorrelationIdContext.clear();
    }

    @Test
    void encodesTheCoreFieldsAsOneJsonLine() {
        LoggingEvent event = new LoggingEvent();
        event.setLoggerName("org.dariusturcu.backend.SomeClass");
        event.setLevel(Level.INFO);
        event.setThreadName("main");
        event.setMessage("something happened");
        event.setLoggerContext((LoggerContext) LoggerFactory.getILoggerFactory());

        String line = new String(encoder.encode(event));

        assertThat(line).contains("\"level\":\"INFO\"");
        assertThat(line).contains("\"logger\":\"org.dariusturcu.backend.SomeClass\"");
        assertThat(line).contains("\"message\":\"something happened\"");
        assertThat(line.trim()).startsWith("{").endsWith("}");
    }

    @Test
    void includesTheCorrelationIdWhenOneIsSetOnTheCurrentThread() {
        CorrelationIdContext.setCurrentRequestId("test-request-id");

        LoggingEvent event = new LoggingEvent();
        event.setLoggerName("org.dariusturcu.backend.SomeClass");
        event.setLevel(Level.INFO);
        event.setThreadName("main");
        event.setMessage("something happened");
        event.setLoggerContext((LoggerContext) LoggerFactory.getILoggerFactory());

        String line = new String(encoder.encode(event));

        assertThat(line).contains("\"requestId\":\"test-request-id\"");
    }

    @Test
    void escapesQuotesAndNewlinesInTheMessage() {
        LoggingEvent event = new LoggingEvent();
        event.setLoggerName("org.dariusturcu.backend.SomeClass");
        event.setLevel(Level.WARN);
        event.setThreadName("main");
        event.setMessage("a \"quoted\" message\nwith a newline");
        event.setLoggerContext((LoggerContext) LoggerFactory.getILoggerFactory());

        String line = new String(encoder.encode(event));

        assertThat(line).contains("a \\\"quoted\\\" message\\nwith a newline");
    }

    @Test
    void masksAnEmailAndIpFromALoginMessage() {
        String line = encode("Login attempt from player@example.com at 203.0.113.42");

        assertThat(line).doesNotContain("player@example.com");
        assertThat(line).doesNotContain("203.0.113.42");
        assertThat(line).contains(LogRedactor.REDACTED);
    }

    @Test
    void masksAPasswordResetTokenInTheMessage() {
        String resetToken = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJyZXNldCJ9.c2lnbmF0dXJlLXZhbHVl";
        String line = encode("Password reset requested with token " + resetToken);

        assertThat(line).doesNotContain(resetToken);
        assertThat(line).contains(LogRedactor.REDACTED);
    }

    @Test
    void masksChatTextThatCarriesAnEmailAndCookie() {
        String line = encode("chat message: reach me at user@host.org cookie: session_hint=abc123");

        assertThat(line).doesNotContain("user@host.org");
        assertThat(line).doesNotContain("session_hint=abc123");
        assertThat(line).contains(LogRedactor.REDACTED);
    }

    @Test
    void masksPersonalDataInMdcValues() {
        LoggingEvent event = baseEvent("a request finished");
        event.setMDCPropertyMap(java.util.Map.of("client", "198.51.100.7"));

        String line = new String(encoder.encode(event));

        assertThat(line).doesNotContain("198.51.100.7");
        assertThat(line).contains(LogRedactor.REDACTED);
    }

    @Test
    void masksPersonalDataInExceptionText() {
        LoggingEvent event = baseEvent("login failed");
        event.setThrowableProxy(new ch.qos.logback.classic.spi.ThrowableProxy(
                new IllegalStateException("bad login for operator@example.com")));

        String line = new String(encoder.encode(event));

        assertThat(line).doesNotContain("operator@example.com");
        assertThat(line).contains(LogRedactor.REDACTED);
    }

    @Test
    void leavesTheCorrelationIdUnmaskedEvenWhenItLooksLikeAToken() {
        CorrelationIdContext.setCurrentRequestId("a1b2c3d4-e5f6-7890-ab12-cd34ef567890");
        String line = encode("ordinary message");

        assertThat(line).contains("\"requestId\":\"a1b2c3d4-e5f6-7890-ab12-cd34ef567890\"");
    }

    private String encode(String message) {
        return new String(encoder.encode(baseEvent(message)));
    }

    private LoggingEvent baseEvent(String message) {
        LoggingEvent event = new LoggingEvent();
        event.setLoggerName("org.dariusturcu.backend.SomeClass");
        event.setLevel(Level.INFO);
        event.setThreadName("main");
        event.setMessage(message);
        event.setLoggerContext((LoggerContext) LoggerFactory.getILoggerFactory());
        return event;
    }
}
