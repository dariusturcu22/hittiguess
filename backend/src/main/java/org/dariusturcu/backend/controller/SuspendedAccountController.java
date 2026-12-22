package org.dariusturcu.backend.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.model.auth.AccountDataRequest;
import org.dariusturcu.backend.model.auth.SuspendedSignInRequest;
import org.dariusturcu.backend.model.auth.SuspendedSignInResponse;
import org.dariusturcu.backend.model.auth.TwoFactorVerifyRequest;
import org.dariusturcu.backend.model.user.PersonalDataExportDTO;
import org.dariusturcu.backend.ratelimit.ClientAddressKey;
import org.dariusturcu.backend.service.SuspendedAccountAccessService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

// The token travels in the body, never in a cookie or header, so nothing is ambient and no other
// route can be reached with it.
@RestController
@RequiredArgsConstructor
@RequestMapping("/auth/suspended")
@Tag(name = "Suspended account data", description = "Export or delete a suspended account")
public class SuspendedAccountController {

    private final SuspendedAccountAccessService suspendedAccountAccessService;

    @Operation(summary = "Prove the password of a suspended account")
    @PostMapping("/sign-in")
    public ResponseEntity<SuspendedSignInResponse> signInSuspended(
            @Valid @RequestBody SuspendedSignInRequest request, HttpServletRequest servletRequest) {
        return ResponseEntity.ok(suspendedAccountAccessService.signIn(
                request.email(), request.password(), ClientAddressKey.of(servletRequest.getRemoteAddr())));
    }

    @Operation(summary = "Complete the two-factor step for a suspended account")
    @PostMapping("/2fa")
    public ResponseEntity<SuspendedSignInResponse> verifySuspendedTwoFactor(
            @Valid @RequestBody TwoFactorVerifyRequest request) {
        return ResponseEntity.ok(
                suspendedAccountAccessService.verifyTwoFactor(request.pendingToken(), request.code()));
    }

    @Operation(summary = "Export a suspended account's own data")
    @PostMapping("/export")
    public ResponseEntity<PersonalDataExportDTO> exportSuspendedAccountData(
            @Valid @RequestBody AccountDataRequest request) {
        return ResponseEntity.ok(suspendedAccountAccessService.exportData(request.accountDataToken()));
    }

    @Operation(summary = "Delete a suspended account")
    @PostMapping("/delete")
    public ResponseEntity<Void> deleteSuspendedAccount(@Valid @RequestBody AccountDataRequest request) {
        suspendedAccountAccessService.deleteAccount(request.accountDataToken());
        return ResponseEntity.noContent().build();
    }
}
