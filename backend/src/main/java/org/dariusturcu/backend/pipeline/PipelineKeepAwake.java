package org.dariusturcu.backend.pipeline;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.TimeUnit;

/**
 * Azure Container Apps counts only incoming requests when it scales an app to zero, so queued
 * pipeline work alone does not keep core running. While jobs are being processed, core requests
 * its own public address. The check reads memory only, so it never wakes a suspended database.
 */
@Component
public class PipelineKeepAwake {
    // Covers the longest retry delay, so a queue that is only waiting on retries stays awake.
    static final Duration RECENT_WORK_WINDOW = RetryBackoff.MAX_DELAY.plusMinutes(5);
    // Well inside the 5 minutes that Azure waits before it scales in.
    private static final long PING_INTERVAL_SECONDS = 60;
    private static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(10);
    private static final String LIVENESS_PATH = "/actuator/health/liveness";
    private static final Logger LOGGER = LoggerFactory.getLogger(PipelineKeepAwake.class);

    private final PipelineStageWorker worker;
    private final RestClient restClient;
    private final String livenessUrl;
    private final Clock clock;

    // Azure sets both values on every container app. Elsewhere they are empty and nothing is sent.
    @Autowired
    public PipelineKeepAwake(PipelineStageWorker worker,
            @Value("${CONTAINER_APP_NAME:}") String appName,
            @Value("${CONTAINER_APP_ENV_DNS_SUFFIX:}") String dnsSuffix) {
        this(worker, appName, dnsSuffix, RestClient.builder().requestFactory(requestFactory()).build(),
                Clock.systemUTC());
    }

    PipelineKeepAwake(PipelineStageWorker worker, String appName, String dnsSuffix, RestClient restClient,
            Clock clock) {
        this.worker = worker;
        this.restClient = restClient;
        this.livenessUrl = appName.isBlank() || dnsSuffix.isBlank()
                ? null : "https://" + appName + "." + dnsSuffix + LIVENESS_PATH;
        this.clock = clock;
    }

    @Scheduled(fixedDelay = PING_INTERVAL_SECONDS, timeUnit = TimeUnit.SECONDS)
    public void stayAwakeWhileWorking() {
        if (livenessUrl == null) {
            return;
        }
        Instant cutoff = clock.instant().minus(RECENT_WORK_WINDOW);
        if (worker.lastWorkedAt().filter(workedAt -> workedAt.isAfter(cutoff)).isEmpty()) {
            return;
        }
        try {
            restClient.get().uri(livenessUrl).retrieve().toBodilessEntity();
        } catch (RuntimeException unreachable) {
            LOGGER.warn("Keep-awake request failed: {}", unreachable.getClass().getSimpleName());
        }
    }

    private static SimpleClientHttpRequestFactory requestFactory() {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(REQUEST_TIMEOUT);
        factory.setReadTimeout(REQUEST_TIMEOUT);
        return factory;
    }
}
