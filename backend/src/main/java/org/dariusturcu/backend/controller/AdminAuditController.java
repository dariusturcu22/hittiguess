package org.dariusturcu.backend.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.model.admin.AdminAuditLogPageDTO;
import org.dariusturcu.backend.security.AdminAccessGuard;
import org.dariusturcu.backend.service.AdminAuditService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/audit")
@RequiredArgsConstructor
@Tag(name = "Admin audit log", description = "Admin-only read of recorded admin write actions")
public class AdminAuditController {

    private final AdminAuditService adminAuditService;
    private final AdminAccessGuard adminAccessGuard;

    @Operation(summary = "Admin audit log, admin only: one page of recorded admin write actions, newest first; "
            + "400 for a negative page or a size outside 1 to 100")
    @GetMapping
    public ResponseEntity<AdminAuditLogPageDTO> auditLog(
            @Parameter(description = "0-based page number, default 0")
            @RequestParam(required = false) Integer page,
            @Parameter(description = "Rows per page, default 50, maximum 100")
            @RequestParam(required = false) Integer size) {
        adminAccessGuard.requireAdmin();
        return ResponseEntity.ok(adminAuditService.list(page, size));
    }
}
