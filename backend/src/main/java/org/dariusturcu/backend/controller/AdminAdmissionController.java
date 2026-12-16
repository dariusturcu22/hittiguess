package org.dariusturcu.backend.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.model.admin.AdminAuditAction;
import org.dariusturcu.backend.model.admin.AdmissionDrainRequest;
import org.dariusturcu.backend.model.admin.AdmissionStatusDTO;
import org.dariusturcu.backend.security.AdminAccessGuard;
import org.dariusturcu.backend.service.AdminAuditService;
import org.dariusturcu.backend.service.GameSessionAdmissionGuard;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/admission")
@RequiredArgsConstructor
@Tag(name = "Admin admission", description = "Admin-only switch that refuses new games before a deploy")
public class AdminAdmissionController {

    private final GameSessionAdmissionGuard admissionGuard;
    private final AdminAccessGuard adminAccessGuard;
    private final AdminAuditService auditService;

    @Operation(summary = "Game admission state, admin only: whether new games are refused and the active-game limit")
    @GetMapping
    public ResponseEntity<AdmissionStatusDTO> status() {
        adminAccessGuard.requireAdmin();
        return ResponseEntity.ok(currentStatus());
    }

    @Operation(summary = "Turn the drain switch on or off, admin only. While on, every new audio check and game start "
            + "answers 503. Games already running continue. The switch lives in memory and resets on restart")
    @PutMapping
    public ResponseEntity<AdmissionStatusDTO> setDraining(@Valid @RequestBody AdmissionDrainRequest request) {
        adminAccessGuard.requireAdmin();
        auditService.record(AdminAuditAction.ADMISSION_SET, "ADMISSION", null,
                request.draining() ? "draining on" : "draining off");
        admissionGuard.setDraining(request.draining());
        return ResponseEntity.ok(currentStatus());
    }

    private AdmissionStatusDTO currentStatus() {
        return new AdmissionStatusDTO(admissionGuard.isDraining(), admissionGuard.getMaxActiveGames());
    }
}
