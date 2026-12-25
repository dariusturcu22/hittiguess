package org.dariusturcu.backend.controller;

import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.dariusturcu.backend.security.util.JwtUtil;
import org.dariusturcu.backend.service.GuestService;
import org.dariusturcu.backend.service.GuestService.GuestSession;
import org.dariusturcu.backend.util.CookieUtil;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import org.dariusturcu.backend.ratelimit.JoinCodeGuard;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class GuestControllerTest {

    private static final long ACCESS_SECONDS = 900L;
    private static final long REFRESH_SECONDS = 604800L;

    @Mock
    private GuestService guestService;
    @Mock
    private CookieUtil cookieUtil;
    @Mock
    private JwtUtil jwtUtil;
    private final MockHttpServletResponse servletResponse = new MockHttpServletResponse();

    private GuestController controller() {
        return new GuestController(guestService, cookieUtil, jwtUtil, new JoinCodeGuard());
    }

    @Test
    void joinSetsTheAccessAndSessionHintCookies() {
        GuestSession session = new GuestSession("access-token", "restore-token", 7L);
        when(guestService.join(eq("KQXJ"), eq("Sam"), eq("fox"), isNull())).thenReturn(session);
        when(cookieUtil.createAccessTokenCookie("access-token", ACCESS_SECONDS))
                .thenReturn(ResponseCookie.from("access_token", "access-token").build());
        when(cookieUtil.createSessionHintCookie(REFRESH_SECONDS))
                .thenReturn(ResponseCookie.from("session_hint", "1").build());
        when(jwtUtil.getExpirationSeconds()).thenReturn(ACCESS_SECONDS);
        when(jwtUtil.getRefreshExpirationSeconds()).thenReturn(REFRESH_SECONDS);

        ResponseEntity<GuestController.GuestSessionResponse> response = controller().join(
                new GuestController.GuestJoinRequest("KQXJ", "Sam", "fox", null), new MockHttpServletRequest(), servletResponse);

        assertThat(response.getBody()).isEqualTo(new GuestController.GuestSessionResponse("restore-token", 7L));
        assertThat(servletResponse.getHeaders(HttpHeaders.SET_COOKIE))
                .anyMatch(header -> header.contains("access_token=access-token"));
        assertThat(servletResponse.getHeaders(HttpHeaders.SET_COOKIE))
                .anyMatch(header -> header.contains("session_hint=1"));
    }

    @Test
    void restoreAlsoRefreshesTheSessionHintCookie() {
        GuestSession session = new GuestSession("new-access", "restore-token", 7L);
        when(guestService.restore("restore-token")).thenReturn(session);
        when(cookieUtil.createAccessTokenCookie("new-access", ACCESS_SECONDS))
                .thenReturn(ResponseCookie.from("access_token", "new-access").build());
        when(cookieUtil.createSessionHintCookie(anyLong()))
                .thenReturn(ResponseCookie.from("session_hint", "1").build());
        when(jwtUtil.getExpirationSeconds()).thenReturn(ACCESS_SECONDS);
        when(jwtUtil.getRefreshExpirationSeconds()).thenReturn(REFRESH_SECONDS);

        ResponseEntity<GuestController.GuestSessionResponse> response = controller().restore(
                new GuestController.GuestRestoreRequest("restore-token"), servletResponse);

        assertThat(response.getBody()).isEqualTo(new GuestController.GuestSessionResponse("restore-token", 7L));
        assertThat(servletResponse.getHeaders(HttpHeaders.SET_COOKIE))
                .anyMatch(header -> header.contains("session_hint=1"));
    }
}
