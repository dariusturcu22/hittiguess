package org.dariusturcu.backend.history;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.model.admin.AdminAuditAction;
import org.dariusturcu.backend.security.AdminAccessGuard;
import org.dariusturcu.backend.service.AdminAuditService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/admin/players")
@RequiredArgsConstructor
@Tag(name = "Admin players", description = "Admin-only estimate of how many people play")
public class AdminPlayerCountController {

    private static final String ACCOUNT_TARGET_TYPE = "USER";

    private final PlayerCountService playerCount;
    private final AdminAccessGuard adminAccessGuard;
    private final AdminAuditService auditService;

    @Operation(summary = "How many people finished a game, without the test accounts, admin only")
    @GetMapping
    public ResponseEntity<PlayerCount> count() {
        adminAccessGuard.requireAdmin();
        return ResponseEntity.ok(playerCount.count());
    }

    @Operation(summary = "Leave an account out of the player count, admin only")
    @PostMapping("/test-accounts")
    public ResponseEntity<Void> markTestAccount(@Valid @RequestBody TestAccountRequest request) {
        adminAccessGuard.requireAdmin();
        playerCount.markTestAccount(request.username());
        auditService.record(AdminAuditAction.TEST_ACCOUNT_MARK, ACCOUNT_TARGET_TYPE, request.username().trim());
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Count a test account again, admin only")
    @DeleteMapping("/test-accounts/{userId}")
    public ResponseEntity<Void> unmarkTestAccount(@PathVariable long userId) {
        adminAccessGuard.requireAdmin();
        playerCount.unmarkTestAccount(userId);
        auditService.record(AdminAuditAction.TEST_ACCOUNT_UNMARK, ACCOUNT_TARGET_TYPE, String.valueOf(userId));
        return ResponseEntity.noContent().build();
    }
}
