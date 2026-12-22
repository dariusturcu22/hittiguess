package org.dariusturcu.backend.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.model.moderation.SubmitContentReportRequest;
import org.dariusturcu.backend.service.ContentReportService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
@Tag(name = "Content reports", description = "Report an abusive playlist, account, or chat message")
public class ContentReportController {

    private final ContentReportService contentReportService;

    @Operation(summary = "Report a playlist the caller can read and does not own; guests are refused")
    @PostMapping("/playlists/{playlistId}/reports")
    public ResponseEntity<Void> reportPlaylist(@PathVariable Long playlistId,
                                               @Valid @RequestBody SubmitContentReportRequest request) {
        contentReportService.reportPlaylist(playlistId, request);
        return ResponseEntity.status(HttpStatus.CREATED).build();
    }

    @Operation(summary = "Report an account's name or picture; the caller shares a group or playlist with it, "
            + "or it owns a public playlist; guests are refused")
    @PostMapping("/users/{userId}/reports")
    public ResponseEntity<Void> reportUser(@PathVariable Long userId,
                                           @Valid @RequestBody SubmitContentReportRequest request) {
        contentReportService.reportUser(userId, request);
        return ResponseEntity.status(HttpStatus.CREATED).build();
    }

    @Operation(summary = "Report another member's chat message, group members only; guests are refused")
    @PostMapping("/groups/{groupId}/chat/messages/{messageId}/reports")
    public ResponseEntity<Void> reportChatMessage(@PathVariable Long groupId,
                                                  @PathVariable Long messageId,
                                                  @Valid @RequestBody SubmitContentReportRequest request) {
        contentReportService.reportChatMessage(groupId, messageId, request);
        return ResponseEntity.status(HttpStatus.CREATED).build();
    }
}
