package org.dariusturcu.backend.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.dariusturcu.backend.model.admin.AdminAuditAction;
import org.dariusturcu.backend.model.admin.PipelineControlResultDTO;
import org.dariusturcu.backend.model.admin.PipelineRunDTO;
import org.dariusturcu.backend.model.admin.ProposalBatchRequest;
import org.dariusturcu.backend.model.admin.ProposalBatchResultDTO;
import org.dariusturcu.backend.model.admin.RecheckSongsRequest;
import org.dariusturcu.backend.model.admin.UpdateCatalogSongRequest;
import org.dariusturcu.backend.pipeline.AdminSongPipelineService;
import org.dariusturcu.backend.security.AdminAccessGuard;
import org.dariusturcu.backend.service.AdminAuditService;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/admin/songs")
@Tag(name = "Admin song pipeline", description = "Admin-only catalog correction, deletion, and pipeline reruns")
public class AdminSongPipelineController {
    private static final String SONG_TARGET_TYPE = "SONG";

    private final AdminSongPipelineService songs;
    private final AdminAccessGuard access;
    private final AdminAuditService auditService;

    public AdminSongPipelineController(
            AdminSongPipelineService songs, AdminAccessGuard access, AdminAuditService auditService) {
        this.songs = songs; this.access = access; this.auditService = auditService;
    }

    @PostMapping("/recheck")
    @Operation(summary = "Queue low-priority recheck runs for songs, skipping those in active games")
    public PipelineControlResultDTO recheckSongs(@Valid @RequestBody RecheckSongsRequest request) {
        access.requireAdmin();
        PipelineControlResultDTO result = songs.recheck(request);
        auditService.record(AdminAuditAction.SONG_RECHECK);
        return result;
    }

    @PostMapping("/{id}/rerun")
    @Operation(summary = "Run the pipeline again for a catalog song")
    public PipelineRunDTO rerunSongPipeline(@PathVariable long id) {
        access.requireAdmin();
        PipelineRunDTO result = songs.rerun(id);
        auditService.record(AdminAuditAction.SONG_RERUN, SONG_TARGET_TYPE, String.valueOf(id));
        return result;
    }

    @PutMapping("/{id}")
    @Operation(summary = "Set the release year or verification status of a catalog song")
    public PipelineControlResultDTO updateCatalogSong(@PathVariable long id, @Valid @RequestBody UpdateCatalogSongRequest request) {
        access.requireAdmin();
        PipelineControlResultDTO result = songs.update(id, request);
        auditService.record(AdminAuditAction.SONG_UPDATE, SONG_TARGET_TYPE, String.valueOf(id));
        return result;
    }

    @PostMapping("/proposals/accept")
    @Operation(summary = "Accept the proposed release years of several songs, skipping songs without a proposal or in active games")
    public ProposalBatchResultDTO acceptProposals(@Valid @RequestBody ProposalBatchRequest request) {
        access.requireAdmin();
        ProposalBatchResultDTO result = songs.acceptProposals(request);
        auditService.record(AdminAuditAction.PROPOSALS_ACCEPT);
        return result;
    }

    @PostMapping("/proposals/dismiss")
    @Operation(summary = "Dismiss the proposed release years of several songs without changing their years")
    public ProposalBatchResultDTO dismissProposals(@Valid @RequestBody ProposalBatchRequest request) {
        access.requireAdmin();
        ProposalBatchResultDTO result = songs.dismissProposals(request);
        auditService.record(AdminAuditAction.PROPOSALS_DISMISS);
        return result;
    }

    @DeleteMapping("/{id}/proposal")
    @Operation(summary = "Dismiss the proposed release year for a catalog song")
    public PipelineControlResultDTO dismissProposal(@PathVariable long id) {
        access.requireAdmin();
        PipelineControlResultDTO result = songs.dismissProposal(id);
        auditService.record(AdminAuditAction.SONG_PROPOSAL_DELETE, SONG_TARGET_TYPE, String.valueOf(id));
        return result;
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Delete a catalog song and its links, refused while an active game uses it")
    public PipelineControlResultDTO deleteCatalogSong(@PathVariable long id) {
        access.requireAdmin();
        PipelineControlResultDTO result = songs.delete(id);
        auditService.record(AdminAuditAction.SONG_DELETE, SONG_TARGET_TYPE, String.valueOf(id));
        return result;
    }

    @PostMapping("/{keepId}/merge/{dropId}")
    @Operation(summary = "Merge a duplicate catalog song into another song")
    public PipelineControlResultDTO mergeSongs(@PathVariable long keepId, @PathVariable long dropId) {
        access.requireAdmin();
        PipelineControlResultDTO result = songs.merge(keepId, dropId);
        auditService.record(AdminAuditAction.SONG_MERGE, SONG_TARGET_TYPE, String.valueOf(keepId),
                "merged " + dropId + " into " + keepId);
        return result;
    }
}
