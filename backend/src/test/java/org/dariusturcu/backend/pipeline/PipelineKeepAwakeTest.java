package org.dariusturcu.backend.pipeline;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class PipelineKeepAwakeTest {
    private static final Instant NOW = Instant.parse("2026-01-01T12:00:00Z");
    private static final String APP_NAME = "core-app";
    private static final String DNS_SUFFIX = "environment.example.test";
    private static final String LIVENESS_URL = "https://core-app.environment.example.test/actuator/health/liveness";

    private final PipelineStageWorker worker = mock(PipelineStageWorker.class);
    private final RestClient.Builder builder = RestClient.builder();
    private final MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();

    private PipelineKeepAwake keepAwake(String appName, String dnsSuffix) {
        return new PipelineKeepAwake(worker, appName, dnsSuffix, builder.build(), Clock.fixed(NOW, ZoneOffset.UTC));
    }

    private void lastWorked(Duration ago) {
        when(worker.lastWorkedAt()).thenReturn(Optional.of(NOW.minus(ago)));
    }

    @Test
    void recentWorkRequestsThePublicLivenessAddress() {
        lastWorked(Duration.ofMinutes(1));
        server.expect(requestTo(LIVENESS_URL)).andRespond(withSuccess());

        keepAwake(APP_NAME, DNS_SUFFIX).stayAwakeWhileWorking();

        server.verify();
    }

    @Test
    void oldWorkSendsNothing() {
        lastWorked(PipelineKeepAwake.RECENT_WORK_WINDOW.plusSeconds(1));

        keepAwake(APP_NAME, DNS_SUFFIX).stayAwakeWhileWorking();

        server.verify();
    }

    @Test
    void aProcessThatHasNotWorkedSendsNothing() {
        when(worker.lastWorkedAt()).thenReturn(Optional.empty());

        keepAwake(APP_NAME, DNS_SUFFIX).stayAwakeWhileWorking();

        server.verify();
    }

    @Test
    void outsideAContainerAppNothingIsSent() {
        lastWorked(Duration.ZERO);

        keepAwake("", "").stayAwakeWhileWorking();

        server.verify();
    }

    @Test
    void aFailedRequestDoesNotEscape() {
        lastWorked(Duration.ZERO);
        server.expect(requestTo(LIVENESS_URL)).andRespond(withStatus(HttpStatus.SERVICE_UNAVAILABLE));

        keepAwake(APP_NAME, DNS_SUFFIX).stayAwakeWhileWorking();

        server.verify();
    }
}
