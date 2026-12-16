package org.dariusturcu.backend.ratelimit;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.slf4j.LoggerFactory;
import org.springframework.mock.web.MockHttpServletRequest;

import static org.assertj.core.api.Assertions.assertThat;

class ClientAddressDiagnosticsTest {

    private static final String INGRESS_ADDRESS = "10.0.0.7";
    private static final String PUBLIC_CLIENT_ADDRESS = "198.51.100.25";
    private static final String FORWARDED_CLIENT_VALUE = "198.51.100.25";

    private ListAppender<ILoggingEvent> logEvents;
    private Logger diagnosticsLogger;

    @BeforeEach
    void captureLogs() {
        diagnosticsLogger = (Logger) LoggerFactory.getLogger(ClientAddressDiagnostics.class);
        logEvents = new ListAppender<>();
        logEvents.start();
        diagnosticsLogger.addAppender(logEvents);
    }

    @AfterEach
    void releaseLogs() {
        diagnosticsLogger.detachAppender(logEvents);
    }

    private static MockHttpServletRequest forwardedRequestFrom(String remoteAddress) {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setRemoteAddr(remoteAddress);
        request.addHeader(ClientAddressDiagnostics.FORWARDED_FOR_HEADER, FORWARDED_CLIENT_VALUE);
        return request;
    }

    @Test
    void aForwardedRequestResolvedToAnInternalAddressWarnsOnceNamingTheProxyProperty() {
        ClientAddressDiagnostics diagnostics = new ClientAddressDiagnostics(true);

        diagnostics.inspect(forwardedRequestFrom(INGRESS_ADDRESS));
        diagnostics.inspect(forwardedRequestFrom(INGRESS_ADDRESS));

        assertThat(logEvents.list).hasSize(1);
        assertThat(logEvents.list.getFirst().getLevel()).isEqualTo(Level.WARN);
        assertThat(logEvents.list.getFirst().getFormattedMessage())
                .contains(ClientAddressDiagnostics.TRUSTED_PROXY_PROPERTY)
                .doesNotContain(INGRESS_ADDRESS);
    }

    @Test
    void aForwardedRequestResolvedToAPublicAddressDoesNotWarn() {
        new ClientAddressDiagnostics(true).inspect(forwardedRequestFrom(PUBLIC_CLIENT_ADDRESS));

        assertThat(logEvents.list).isEmpty();
    }

    @Test
    void aDirectRequestFromAnInternalAddressDoesNotWarn() {
        MockHttpServletRequest healthProbe = new MockHttpServletRequest();
        healthProbe.setRemoteAddr(INGRESS_ADDRESS);

        new ClientAddressDiagnostics(true).inspect(healthProbe);

        assertThat(logEvents.list).isEmpty();
    }

    @Test
    void theCheckStaysOffOutsideProduction() {
        new ClientAddressDiagnostics(false).inspect(forwardedRequestFrom(INGRESS_ADDRESS));

        assertThat(logEvents.list).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(strings = {"10.1.2.3", "172.20.0.5", "192.168.1.9", "127.0.0.1", "100.64.0.1", "100.127.255.254",
            "169.254.10.10", "::1", "fd00::1", "fe80::1"})
    void internalAddressRangesAreRecognised(String address) {
        assertThat(ClientAddressDiagnostics.isInternalAddress(address)).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {"198.51.100.25", "100.63.255.255", "100.128.0.1", "2001:db8::1"})
    void publicAddressesAreNotInternal(String address) {
        assertThat(ClientAddressDiagnostics.isInternalAddress(address)).isFalse();
    }
}
