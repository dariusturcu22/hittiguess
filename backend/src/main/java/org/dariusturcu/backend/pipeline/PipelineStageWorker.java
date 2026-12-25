package org.dariusturcu.backend.pipeline;

import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.service.ApiUsageService;
import org.dariusturcu.backend.service.LlmSpendGuard;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;

/** Stage slots lease within the shared concurrency limit and run bounded bursts. */
@Component
public class PipelineStageWorker {
    public static final int DEFAULT_BURST_LIMIT = 20;
    private static final int MINIMUM_BURST_LIMIT = 1;
    private static final Logger LOGGER = LoggerFactory.getLogger(PipelineStageWorker.class);
    private static final Runnable NOTHING_AFTER_LEASE = () -> { };
    private final PipelineJobService engine;
    private final StagePayloads payloads;
    private final AiStageClient client;
    private final PipelineCompletionService completion;
    private final ApiUsageService usage;
    private final LlmSpendGuard llmSpendGuard;
    private final PipelineSettings settings;
    private final StageConcurrency concurrency;
    private final int burstLimit;
    private final String owner = UUID.randomUUID().toString();
    private final AtomicBoolean spendHoldActive = new AtomicBoolean();
    private final AtomicBoolean quotaHoldActive = new AtomicBoolean();
    private volatile Instant lastWorkedAt;

    public PipelineStageWorker(PipelineJobService engine, StagePayloads payloads, AiStageClient client,
            PipelineCompletionService completion, ApiUsageService usage, LlmSpendGuard llmSpendGuard,
            PipelineSettings settings) {
        this(engine, payloads, client, completion, usage, llmSpendGuard, settings,
                StageConcurrency.defaults(), DEFAULT_BURST_LIMIT);
    }

    @Autowired
    public PipelineStageWorker(PipelineJobService engine, StagePayloads payloads, AiStageClient client,
            PipelineCompletionService completion, ApiUsageService usage, LlmSpendGuard llmSpendGuard,
            PipelineSettings settings, StageConcurrency concurrency,
            @Value("${pipeline.stages.burst-limit:" + DEFAULT_BURST_LIMIT + "}") int burstLimit) {
        if (burstLimit < MINIMUM_BURST_LIMIT) {
            throw new IllegalArgumentException("The burst limit must be at least one job");
        }
        this.engine = engine;
        this.payloads = payloads;
        this.client = client;
        this.completion = completion;
        this.usage = usage;
        this.llmSpendGuard = llmSpendGuard;
        this.settings = settings;
        this.concurrency = concurrency;
        this.burstLimit = burstLimit;
    }

    /** Checks for due work before leasing a burst. */
    public int work(PipelineStage stage) {
        try {
            if (!engine.hasDueWork(stage)) {
                return 0;
            }
        } catch (RuntimeException unavailable) {
            LOGGER.warn("Pipeline stage {} postponed: {}", stage, unavailable.getClass().getSimpleName());
            return 0;
        }
        return drain(stage, NOTHING_AFTER_LEASE);
    }

    /** The lease callback starts another slot before a potentially slow AI call. */
    public int drain(PipelineStage stage, Runnable afterLease) {
        int processed = 0;
        while (processed < burstLimit) {
            Optional<PipelineJob> leased;
            try {
                if (isHeldBySpendCeiling(stage)) {
                    return processed;
                }
                boolean allowBackfill = stage != PipelineStage.YOUTUBE_METADATA || isBackfillWithinQuota();
                leased = engine.leaseWithinLimit(stage, owner, allowBackfill, concurrency.limit(stage));
            } catch (RuntimeException unavailable) {
                LOGGER.warn("Pipeline stage {} postponed: {}", stage, unavailable.getClass().getSimpleName());
                return processed;
            }
            if (leased.isEmpty()) {
                return processed;
            }
            processed++;
            lastWorkedAt = Instant.now();
            afterLease.run();
            execute(leased.get());
            lastWorkedAt = Instant.now();
        }
        return processed;
    }

    /** When this process last started or finished a job. Empty until the first one. */
    public Optional<Instant> lastWorkedAt() {
        return Optional.ofNullable(lastWorkedAt);
    }

    private boolean isBackfillWithinQuota() {
        boolean held = usage.youtubeUnitsRemaining() < settings.youtubeReserveUnits();
        if (!quotaHoldActive.getAndSet(held) && held) {
            LOGGER.warn("YouTube backfill held: the daily quota is near its limit");
        }
        return !held;
    }

    // Slots poll a held stage repeatedly, so the hold is logged only when it starts.
    private boolean isHeldBySpendCeiling(PipelineStage stage) {
        if (stage != PipelineStage.LLM_RECONCILIATION) {
            return false;
        }
        boolean held = llmSpendGuard.isLlmSpendPaused();
        boolean wasHeld = spendHoldActive.getAndSet(held);
        if (held && !wasHeld) {
            LOGGER.warn("Pipeline stage {} held: an LLM cost ceiling is reached", stage);
        }
        return held;
    }

    private void execute(PipelineJob job) {
        try {
            PipelineRun run = engine.findRun(job.runId()).orElseThrow();
            JsonNode request = payloads.request(run, job.stage(), engine.jobsOfRun(run.id()));
            JsonNode result = client.execute(job.stage(), request);
            completion.complete(job, owner, result);
        } catch (AiStageFailure failure) {
            report(job, failure);
        } catch (LeaseNotHeldException lostLease) {
            LOGGER.info("Pipeline job {} no longer belongs to this worker", job.id());
        } catch (ConflictException permanentConflict) {
            failPermanentQuietly(job, permanentConflict.getMessage());
        } catch (RuntimeException failure) {
            failQuietly(job, "Stage processing failed: " + failure.getClass().getSimpleName());
        }
    }

    private void report(PipelineJob job, AiStageFailure failure) {
        try {
            if (failure.retryAfter() != null) {
                engine.reschedule(job.id(), owner, failure.retryAfter());
            } else if (failure.classification().kind() == FailureKind.PERMANENT) {
                engine.failPermanent(job.id(), owner, failure.getMessage());
            } else {
                engine.failTransient(job.id(), owner, failure.getMessage(), failure.classification().keyRejected());
            }
        } catch (RuntimeException reportFailure) {
            LOGGER.warn("Pipeline job {} outcome not recorded, its lease will expire: {}", job.id(),
                    reportFailure.getClass().getSimpleName());
        }
    }

    private void failPermanentQuietly(PipelineJob job, String reason) {
        try {
            engine.failPermanent(job.id(), owner, reason);
        } catch (RuntimeException reportFailure) {
            LOGGER.warn("Pipeline job {} outcome not recorded, its lease will expire: {}", job.id(),
                    reportFailure.getClass().getSimpleName());
        }
    }

    private void failQuietly(PipelineJob job, String reason) {
        try {
            engine.failTransient(job.id(), owner, reason, false);
        } catch (RuntimeException reportFailure) {
            LOGGER.warn("Pipeline job {} outcome not recorded, its lease will expire: {}", job.id(),
                    reportFailure.getClass().getSimpleName());
        }
    }
}
