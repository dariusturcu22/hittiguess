package org.dariusturcu.backend.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.model.admin.AdminAuditAction;
import org.dariusturcu.backend.model.admin.RegistrationStatusDTO;
import org.dariusturcu.backend.model.admin.RegistrationWaitlistRequest;
import org.dariusturcu.backend.security.AdminAccessGuard;
import org.dariusturcu.backend.service.AdminAuditService;
import org.dariusturcu.backend.service.RegistrationGate;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/registration")
@RequiredArgsConstructor
@Tag(name = "Admin registration", description = "Admin-only switch that turns new sign-ups into a waitlist")
public class AdminRegistrationController {

    private static final String REGISTRATION_TARGET_TYPE = "REGISTRATION";

    private final RegistrationGate registrationGate;
    private final AdminAccessGuard adminAccessGuard;
    private final AdminAuditService auditService;

    @Operation(summary = "Registration state, admin only: whether new sign-ups are paused as a waitlist")
    @GetMapping
    public ResponseEntity<RegistrationStatusDTO> status() {
        adminAccessGuard.requireAdmin();
        return ResponseEntity.ok(currentStatus());
    }

    @Operation(summary = "Turn the registration waitlist on or off, admin only. While on, every new sign-up "
            + "answers 503 with a waitlist message and creates no account. Existing accounts keep logging in. "
            + "The switch lives in memory and resets on restart")
    @PutMapping
    public ResponseEntity<RegistrationStatusDTO> setWaitlist(@Valid @RequestBody RegistrationWaitlistRequest request) {
        adminAccessGuard.requireAdmin();
        auditService.record(AdminAuditAction.REGISTRATION_WAITLIST_SET, REGISTRATION_TARGET_TYPE, null,
                request.waitlistEnabled() ? "waitlist on" : "waitlist off");
        registrationGate.setWaitlistEnabled(request.waitlistEnabled());
        return ResponseEntity.ok(currentStatus());
    }

    private RegistrationStatusDTO currentStatus() {
        return new RegistrationStatusDTO(registrationGate.isWaitlistEnabled());
    }
}
