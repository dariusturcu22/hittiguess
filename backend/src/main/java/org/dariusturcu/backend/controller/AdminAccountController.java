package org.dariusturcu.backend.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.model.admin.AdminAuditAction;
import org.dariusturcu.backend.model.moderation.ChatMutedAccountDTO;
import org.dariusturcu.backend.model.moderation.SuspendedAccountDTO;
import org.dariusturcu.backend.security.AdminAccessGuard;
import org.dariusturcu.backend.service.AccountSuspensionService;
import org.dariusturcu.backend.service.AdminAuditService;
import org.dariusturcu.backend.service.ChatMuteService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/admin/accounts")
@RequiredArgsConstructor
@Tag(name = "Admin accounts", description = "Admin-only account suspension and chat mute")
public class AdminAccountController {

    private static final String ACCOUNT_TARGET_TYPE = "USER";

    private final AccountSuspensionService accountSuspensionService;
    private final ChatMuteService chatMuteService;
    private final AdminAccessGuard adminAccessGuard;
    private final AdminAuditService auditService;

    @Operation(summary = "Suspended accounts, newest first, admin only")
    @GetMapping("/suspended")
    public ResponseEntity<List<SuspendedAccountDTO>> suspendedAccounts() {
        adminAccessGuard.requireAdmin();
        return ResponseEntity.ok(accountSuspensionService.suspendedAccounts());
    }

    @Operation(summary = "Suspend an account and end its sessions, admin only")
    @PostMapping("/{userId}/suspend")
    public ResponseEntity<Void> suspendAccount(@PathVariable Long userId) {
        adminAccessGuard.requireAdmin();
        accountSuspensionService.suspend(userId);
        auditService.record(AdminAuditAction.ACCOUNT_SUSPEND, ACCOUNT_TARGET_TYPE, String.valueOf(userId));
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Lift the suspension of an account, admin only")
    @PostMapping("/{userId}/unsuspend")
    public ResponseEntity<Void> unsuspendAccount(@PathVariable Long userId) {
        adminAccessGuard.requireAdmin();
        accountSuspensionService.unsuspend(userId);
        auditService.record(AdminAuditAction.ACCOUNT_UNSUSPEND, ACCOUNT_TARGET_TYPE, String.valueOf(userId));
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Accounts with muted chat, by username, admin only")
    @GetMapping("/chat-muted")
    public ResponseEntity<List<ChatMutedAccountDTO>> chatMutedAccounts() {
        adminAccessGuard.requireAdmin();
        return ResponseEntity.ok(chatMuteService.mutedAccounts());
    }

    @Operation(summary = "Stop an account from sending chat messages, admin only")
    @PostMapping("/{userId}/mute-chat")
    public ResponseEntity<Void> muteAccountChat(@PathVariable Long userId) {
        adminAccessGuard.requireAdmin();
        chatMuteService.mute(userId);
        auditService.record(AdminAuditAction.ACCOUNT_CHAT_MUTE, ACCOUNT_TARGET_TYPE, String.valueOf(userId));
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Let a muted account send chat messages again, admin only")
    @PostMapping("/{userId}/unmute-chat")
    public ResponseEntity<Void> unmuteAccountChat(@PathVariable Long userId) {
        adminAccessGuard.requireAdmin();
        chatMuteService.unmute(userId);
        auditService.record(AdminAuditAction.ACCOUNT_CHAT_UNMUTE, ACCOUNT_TARGET_TYPE, String.valueOf(userId));
        return ResponseEntity.noContent().build();
    }
}
