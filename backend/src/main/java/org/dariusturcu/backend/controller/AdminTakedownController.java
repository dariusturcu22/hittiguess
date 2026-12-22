package org.dariusturcu.backend.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.model.moderation.TakedownRequest;
import org.dariusturcu.backend.model.moderation.TakedownTargetDTO;
import org.dariusturcu.backend.model.moderation.TakedownTargetType;
import org.dariusturcu.backend.security.AdminAccessGuard;
import org.dariusturcu.backend.service.TakedownService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/takedowns")
@RequiredArgsConstructor
@Tag(name = "Admin takedowns", description = "Admin-only removal of playlists, profile pictures, and songs")
public class AdminTakedownController {

    private final TakedownService takedownService;
    private final AdminAccessGuard adminAccessGuard;

    @Operation(summary = "Name what a takedown would remove, by id or, for pictures, by username, admin only")
    @GetMapping("/target")
    public ResponseEntity<TakedownTargetDTO> takedownTarget(@RequestParam TakedownTargetType targetType,
                                                            @RequestParam String reference) {
        adminAccessGuard.requireAdmin();
        return ResponseEntity.ok(takedownService.findTarget(targetType, reference));
    }

    @Operation(summary = "Permanently remove a playlist, a profile's pictures, or a song, and record it, admin only")
    @PostMapping
    public ResponseEntity<Void> takeDown(@Valid @RequestBody TakedownRequest request) {
        adminAccessGuard.requireAdmin();
        takedownService.takeDown(request);
        return ResponseEntity.noContent().build();
    }
}
