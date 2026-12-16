package org.dariusturcu.backend.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.dariusturcu.backend.model.admin.*;
import org.dariusturcu.backend.model.song.AdminCatalogSeedingRequest;
import org.dariusturcu.backend.model.song.EnqueueResultDTO;
import org.dariusturcu.backend.pipeline.AdminPipelineService;
import org.dariusturcu.backend.pipeline.PipelineLane;
import org.dariusturcu.backend.pipeline.PipelineRunStatus;
import org.dariusturcu.backend.pipeline.RunQueueState;
import org.dariusturcu.backend.security.AdminAccessGuard;
import org.dariusturcu.backend.service.AdminAuditService;
import org.springframework.web.bind.annotation.*;

import java.util.Locale;

@RestController
@RequestMapping("/api/admin")
@Tag(name = "Admin pipeline", description = "Admin-only stage queues, batches, and pipeline controls")
public class AdminPipelineController {
    private static final String STAGE_TARGET_TYPE = "STAGE";
    private static final String RUN_TARGET_TYPE = "PIPELINE_RUN";
    private static final String BATCH_TARGET_TYPE = "IMPORT_BATCH";

    private final AdminPipelineService pipeline;
    private final AdminAccessGuard access;
    private final AdminAuditService auditService;

    public AdminPipelineController(
            AdminPipelineService pipeline, AdminAccessGuard access, AdminAuditService auditService) {
        this.pipeline = pipeline;
        this.access = access;
        this.auditService = auditService;
    }

    @GetMapping("/queues")
    @Operation(summary = "Stage queues, counts, pace, cooldowns, estimates, and the YouTube reserve")
    public QueueOverviewDTO queues() { access.requireAdmin(); return pipeline.queues(); }

    @GetMapping("/queues/{stage}/jobs")
    @Operation(summary = "Jobs of one stage, filtered by status including RETRYING, 25 per page")
    public QueueJobPageDTO jobs(@PathVariable String stage, @RequestParam(required = false) String status,
            @RequestParam(required = false) Integer page) {
        access.requireAdmin(); return pipeline.jobs(stage, status, page);
    }

    @GetMapping("/runs")
    @Operation(summary = "Pipeline songs with their stage progress, filtered by run status and lane, 25 per page")
    public PipelineRunPageDTO runs(@RequestParam(required = false) String status,
            @RequestParam(required = false) String lane, @RequestParam(required = false) String state,
            @RequestParam(required = false) Integer page) {
        access.requireAdmin();
        return pipeline.runs(parse(PipelineRunStatus.class, status), parse(PipelineLane.class, lane), parse(RunQueueState.class, state), page);
    }

    @PostMapping("/queues/{stage}/pause")
    @Operation(summary = "Pause a stage after its current job finishes")
    public PipelineControlResultDTO pauseStage(@PathVariable String stage) {
        access.requireAdmin();
        PipelineControlResultDTO result = pipeline.pause(stage, true);
        auditService.record(AdminAuditAction.QUEUE_PAUSE, STAGE_TARGET_TYPE, stage);
        return result;
    }

    @PostMapping("/queues/{stage}/resume")
    @Operation(summary = "Resume a paused stage")
    public PipelineControlResultDTO resumeStage(@PathVariable String stage) {
        access.requireAdmin();
        PipelineControlResultDTO result = pipeline.pause(stage, false);
        auditService.record(AdminAuditAction.QUEUE_RESUME, STAGE_TARGET_TYPE, stage);
        return result;
    }

    @PostMapping("/pipeline/pause")
    @Operation(summary = "Pause all stage queues")
    public PipelineControlResultDTO pausePipeline() {
        access.requireAdmin();
        PipelineControlResultDTO result = pipeline.pauseAll(true);
        auditService.record(AdminAuditAction.PIPELINE_PAUSE);
        return result;
    }

    @PostMapping("/pipeline/resume")
    @Operation(summary = "Resume all stage queues")
    public PipelineControlResultDTO resumePipeline() {
        access.requireAdmin();
        PipelineControlResultDTO result = pipeline.pauseAll(false);
        auditService.record(AdminAuditAction.PIPELINE_RESUME);
        return result;
    }

    @PostMapping("/runs/{id}/retry")
    @Operation(summary = "Retry a failed pipeline run with fresh attempts")
    public PipelineControlResultDTO retryRun(@PathVariable long id) {
        access.requireAdmin();
        PipelineControlResultDTO result = pipeline.retry(id);
        auditService.record(AdminAuditAction.RUN_RETRY, RUN_TARGET_TYPE, String.valueOf(id));
        return result;
    }

    @PostMapping("/runs/{id}/discard")
    @Operation(summary = "Discard an active or failed pipeline run")
    public PipelineControlResultDTO discardRun(@PathVariable long id) {
        access.requireAdmin();
        PipelineControlResultDTO result = pipeline.discard(id);
        auditService.record(AdminAuditAction.RUN_DISCARD, RUN_TARGET_TYPE, String.valueOf(id));
        return result;
    }

    @PostMapping("/runs/{id}/bump")
    @Operation(summary = "Raise a run above other waiting work in its lane")
    public PipelineControlResultDTO bumpRun(@PathVariable long id) {
        access.requireAdmin();
        PipelineControlResultDTO result = pipeline.bump(id);
        auditService.record(AdminAuditAction.RUN_BUMP, RUN_TARGET_TYPE, String.valueOf(id));
        return result;
    }

    @PostMapping("/queues/retry-failed")
    @Operation(summary = "Retry all failed runs that have no other active run for the same video")
    public PipelineControlResultDTO retryFailedRuns(@RequestParam(required = false) String stage) {
        access.requireAdmin();
        PipelineControlResultDTO result = pipeline.retryAll(stage);
        auditService.record(AdminAuditAction.QUEUE_RETRY_FAILED, STAGE_TARGET_TYPE, stage);
        return result;
    }

    @GetMapping("/batches")
    @Operation(summary = "Import batches with progress, skipped duplicates, and drain estimates, 25 per page")
    public ImportBatchPageDTO batches(@RequestParam(required = false) Integer page) { access.requireAdmin(); return pipeline.batches(page); }

    @PostMapping("/batches/{id}/cancel")
    @Operation(summary = "Cancel a batch and discard late results from jobs already running")
    public PipelineControlResultDTO cancelBatch(@PathVariable long id) {
        access.requireAdmin();
        PipelineControlResultDTO result = pipeline.cancel(id);
        auditService.record(AdminAuditAction.BATCH_CANCEL, BATCH_TARGET_TYPE, String.valueOf(id));
        return result;
    }

    @PostMapping("/pipeline/enqueue")
    @Operation(summary = "Add a playlist or video IDs to a batch and report skipped known or queued videos")
    public EnqueueResultDTO enqueuePipeline(@jakarta.validation.Valid @RequestBody AdminCatalogSeedingRequest request) {
        access.requireAdmin();
        EnqueueResultDTO result = pipeline.enqueue(request);
        auditService.record(AdminAuditAction.PIPELINE_ENQUEUE);
        return result;
    }

    @PostMapping("/pipeline/run-now")
    @Operation(summary = "Queue one video at the highest backfill priority")
    public PipelineRunDTO runPipelineNow(@jakarta.validation.Valid @RequestBody RunNowRequest request) {
        access.requireAdmin();
        PipelineRunDTO result = pipeline.runNow(request.youtubeId());
        auditService.record(AdminAuditAction.PIPELINE_RUN_NOW);
        return result;
    }

    private static <EnumType extends Enum<EnumType>> EnumType parse(Class<EnumType> type, String value) {
        if (value == null || value.isBlank()) { return null; }
        try { return Enum.valueOf(type, value.toUpperCase(Locale.ROOT)); }
        catch (IllegalArgumentException invalid) { throw new IllegalArgumentException("Unknown " + type.getSimpleName()); }
    }
}
