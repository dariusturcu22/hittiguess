package org.dariusturcu.backend.controller;

import io.swagger.v3.oas.annotations.Operation;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.dariusturcu.backend.ratelimit.ClientAddressKey;
import org.dariusturcu.backend.ratelimit.JoinCodeGuard;
import org.dariusturcu.backend.security.util.JwtUtil;
import org.dariusturcu.backend.service.GuestService;
import org.dariusturcu.backend.service.GuestService.GuestSession;
import org.dariusturcu.backend.util.CookieUtil;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

// Lets a person join one in-room game with no account, by the group's 4-letter join code.
// The guest access token is set as the access cookie so the normal auth filter and the
// WebSocket handshake accept it. The durable restore token is returned in the body for the
// client to keep, so a page refresh can restore the guest.
@RestController
@RequestMapping("/api/guest")
public class GuestController {

    private final GuestService guestService;
    private final CookieUtil cookieUtil;
    private final JwtUtil jwtUtil;

    private final JoinCodeGuard joinCodeGuard;

    public GuestController(GuestService guestService, CookieUtil cookieUtil, JwtUtil jwtUtil,
                           JoinCodeGuard joinCodeGuard) {
        this.joinCodeGuard = joinCodeGuard;
        this.guestService = guestService;
        this.cookieUtil = cookieUtil;
        this.jwtUtil = jwtUtil;
    }

    public record GuestJoinRequest(
            @NotBlank String code,
            @NotBlank String name,
            @NotBlank String pictureId,
            String restoreToken) {
    }

    public record GuestCodeCheckRequest(@NotBlank String code, String restoreToken) {
    }

    public record GuestRestoreRequest(@NotBlank String restoreToken) {
    }

    public record GuestSessionResponse(String restoreToken, Long groupId) {
    }

    @Operation(summary = "Join an in-room game as a guest with a 4-letter code")
    @PostMapping("/join")
    public ResponseEntity<GuestSessionResponse> join(
            @Valid @RequestBody GuestJoinRequest request,
            HttpServletRequest servletRequest,
            HttpServletResponse response) {
        GuestSession session = joinCodeGuard.guard(
                ClientAddressKey.of(servletRequest.getRemoteAddr()),
                () -> guestService.join(request.code(), request.name(), request.pictureId(),
                        request.restoreToken()));
        return respondWithSession(session, response);
    }

    @Operation(summary = "Check that a guest can join with a 4-letter code, before the name and picture")
    @PostMapping("/check-code")
    public ResponseEntity<Void> checkCode(
            @Valid @RequestBody GuestCodeCheckRequest request,
            HttpServletRequest servletRequest) {
        joinCodeGuard.guard(ClientAddressKey.of(servletRequest.getRemoteAddr()), () -> {
            guestService.checkCode(request.code(), request.restoreToken());
            return null;
        });
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Restore a guest session from its restore token after a refresh")
    @PostMapping("/restore")
    public ResponseEntity<GuestSessionResponse> restore(
            @Valid @RequestBody GuestRestoreRequest request,
            HttpServletResponse response) {
        GuestSession session = guestService.restore(request.restoreToken());
        return respondWithSession(session, response);
    }

    private ResponseEntity<GuestSessionResponse> respondWithSession(GuestSession session, HttpServletResponse response) {
        response.addHeader(HttpHeaders.SET_COOKIE,
                cookieUtil.createAccessTokenCookie(session.accessToken(), jwtUtil.getExpirationSeconds()).toString());
        // The Next.js proxy uses this hint cookie to let the guest reach the lobby and game routes.
        response.addHeader(HttpHeaders.SET_COOKIE,
                cookieUtil.createSessionHintCookie(jwtUtil.getRefreshExpirationSeconds()).toString());
        return ResponseEntity.ok(new GuestSessionResponse(session.restoreToken(), session.groupId()));
    }
}
