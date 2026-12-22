package org.dariusturcu.backend.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.model.admin.AdminAuditAction;
import org.dariusturcu.backend.model.moderation.AdminContentReportPageDTO;
import org.dariusturcu.backend.model.moderation.ContentReportTargetType;
import org.dariusturcu.backend.security.AdminAccessGuard;
import org.dariusturcu.backend.service.AdminAuditService;
import org.dariusturcu.backend.service.ContentReportService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/content-reports")
@RequiredArgsConstructor
@Tag(name = "Admin content report review", description = "Admin-only queue over reported playlists, accounts, and chat messages")
public class AdminContentReportController {

    private final ContentReportService contentReportService;
    private final AdminAccessGuard adminAccessGuard;
    private final AdminAuditService auditService;

    @Operation(summary = "One page of targets with open reports, oldest report first, admin only")
    @GetMapping("/queue")
    public ResponseEntity<AdminContentReportPageDTO> contentQueue(@RequestParam(required = false) Integer page,
                                                                  @RequestParam(required = false) Integer size) {
        adminAccessGuard.requireAdmin();
        return ResponseEntity.ok(contentReportService.reviewQueue(page, size));
    }

    @Operation(summary = "Mark a target's open reports as upheld without changing the content, admin only")
    @PostMapping("/{targetType}/{targetId}/resolve")
    public ResponseEntity<Void> resolveContent(@PathVariable ContentReportTargetType targetType,
                                               @PathVariable Long targetId) {
        adminAccessGuard.requireAdmin();
        contentReportService.resolve(targetType, targetId);
        record(AdminAuditAction.CONTENT_REPORT_RESOLVE, targetType, targetId);
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Dismiss a target's open reports, admin only")
    @PostMapping("/{targetType}/{targetId}/dismiss")
    public ResponseEntity<Void> dismissContent(@PathVariable ContentReportTargetType targetType,
                                               @PathVariable Long targetId) {
        adminAccessGuard.requireAdmin();
        contentReportService.dismiss(targetType, targetId);
        record(AdminAuditAction.CONTENT_REPORT_DISMISS, targetType, targetId);
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Hide a reported playlist from Explore and close its reports, admin only")
    @PostMapping("/playlists/{playlistId}/hide")
    public ResponseEntity<Void> hidePlaylist(@PathVariable Long playlistId) {
        adminAccessGuard.requireAdmin();
        contentReportService.hidePlaylist(playlistId);
        record(AdminAuditAction.PLAYLIST_HIDE, ContentReportTargetType.PLAYLIST, playlistId);
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Delete a reported chat message and close its reports, admin only")
    @PostMapping("/chat-messages/{messageId}/delete")
    public ResponseEntity<Void> deleteChatMessage(@PathVariable Long messageId) {
        adminAccessGuard.requireAdmin();
        contentReportService.deleteChatMessage(messageId);
        record(AdminAuditAction.CHAT_MESSAGE_DELETE, ContentReportTargetType.CHAT_MESSAGE, messageId);
        return ResponseEntity.noContent().build();
    }

    private void record(AdminAuditAction action, ContentReportTargetType targetType, Long targetId) {
        auditService.record(action, targetType.name(), String.valueOf(targetId));
    }
}
