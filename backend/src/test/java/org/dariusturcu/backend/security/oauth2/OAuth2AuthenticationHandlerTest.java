package org.dariusturcu.backend.security.oauth2;

import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.security.util.JwtUtil;
import org.dariusturcu.backend.service.AuthService;
import org.dariusturcu.backend.util.CookieUtil;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.endpoint.OAuth2AuthorizationRequest;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Collection;
import java.util.List;
import java.util.Map;

import static org.mockito.Mockito.mock;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class OAuth2AuthenticationHandlerTest {

    private static final String REDIRECT_URI = "http://localhost:3000/oauth2/redirect";
    private static final String FRONTEND_URL = "http://localhost:3000";
    private static final String PENDING_TOKEN = "pending-token";

    @Mock
    private JwtUtil jwtUtil;
    @Mock
    private AuthService authService;

    private User googleUser() {
        User user = new User();
        user.setId(7L);
        user.setUsername("Google Player");
        user.setEmail("google.player@example.com");
        user.setRole(Role.USER);
        user.setEmailVerified(true);
        return user;
    }

    private OAuth2AuthenticationSuccessHandler successHandler() {
        CookieUtil cookieUtil = new CookieUtil();
        ReflectionTestUtils.setField(cookieUtil, "appEnv", "dev");
        OAuth2AuthenticationSuccessHandler handler =
                new OAuth2AuthenticationSuccessHandler(
                        jwtUtil, cookieUtil, new HttpCookieOAuth2AuthorizationRequestRepository(), authService);
        ReflectionTestUtils.setField(handler, "redirectUri", REDIRECT_URI);
        ReflectionTestUtils.setField(handler, "frontendUrl", FRONTEND_URL);
        return handler;
    }

    private MockHttpServletRequest requestWithSavedAuthorizationRequest(
            String returnTo, MockHttpServletResponse saveResponse) {
        OAuth2AuthorizationRequest.Builder requestBuilder = OAuth2AuthorizationRequest.authorizationCode()
                .clientId("google-client-id")
                .authorizationUri("https://accounts.google.com/o/oauth2/auth")
                .redirectUri("http://localhost:8080/login/oauth2/code/google");
        if (returnTo != null) {
            requestBuilder.additionalParameters(Map.of("returnTo", returnTo));
        }
        new HttpCookieOAuth2AuthorizationRequestRepository().saveAuthorizationRequest(
                requestBuilder.build(), new MockHttpServletRequest(), saveResponse);
        MockHttpServletRequest callbackRequest = new MockHttpServletRequest();
        callbackRequest.setCookies(saveResponse.getCookies());
        return callbackRequest;
    }

    private UsernamePasswordAuthenticationToken googleAuthentication() {
        return googleAuthentication(googleUser());
    }

    private UsernamePasswordAuthenticationToken googleAuthentication(User user) {
        CustomOAuth2User principal = new CustomOAuth2User(user, Map.of("sub", "google-subject-1"));
        return new UsernamePasswordAuthenticationToken(principal, null, List.of());
    }

    private void stubTokenCookies() {
        when(jwtUtil.generateToken(org.mockito.ArgumentMatchers.any(User.class))).thenReturn("access-token");
        when(authService.createAndSaveRefreshToken(
                org.mockito.ArgumentMatchers.any(User.class), org.mockito.ArgumentMatchers.eq(false)))
                .thenReturn("refresh-token");
        when(jwtUtil.getExpirationSeconds()).thenReturn(900L);
        when(jwtUtil.getRefreshExpirationSeconds()).thenReturn(604800L);
    }

    @Test
    void successSetsTokenCookiesAndRedirectsToTheFrontend() throws Exception {
        User user = googleUser();
        when(jwtUtil.generateToken(user)).thenReturn("access-token");
        when(authService.createAndSaveRefreshToken(user, false)).thenReturn("refresh-token");
        when(jwtUtil.getExpirationSeconds()).thenReturn(900L);
        when(jwtUtil.getRefreshExpirationSeconds()).thenReturn(604800L);
        CustomOAuth2User principal = new CustomOAuth2User(user, Map.of("sub", "google-subject-1"));
        UsernamePasswordAuthenticationToken authentication =
                new UsernamePasswordAuthenticationToken(principal, null, List.of());
        MockHttpServletResponse response = new MockHttpServletResponse();

        successHandler().onAuthenticationSuccess(new MockHttpServletRequest(), response, authentication);

        assertThat(response.getRedirectedUrl()).isEqualTo(REDIRECT_URI);
        verify(authService).recordSignIn();
        Collection<String> setCookieHeaders = response.getHeaders("Set-Cookie");
        // Access, refresh, session hint, and the deletion of the earlier refresh cookie path.
        assertThat(setCookieHeaders).hasSize(4);
        assertThat(setCookieHeaders)
                .anyMatch(header -> header.startsWith("refresh_token=refresh-token") && header.contains("Path=/auth;"))
                .anyMatch(header -> header.startsWith("refresh_token=;") && header.contains("Path=/auth/refresh;"));
    }

    @Test
    void successCarriesAReturnToDestinationThroughToTheFrontend() throws Exception {
        stubTokenCookies();
        MockHttpServletResponse saveResponse = new MockHttpServletResponse();
        MockHttpServletRequest callbackRequest =
                requestWithSavedAuthorizationRequest("/groups/join/abc123", saveResponse);
        MockHttpServletResponse response = new MockHttpServletResponse();

        successHandler().onAuthenticationSuccess(callbackRequest, response, googleAuthentication());

        assertThat(response.getRedirectedUrl()).isEqualTo(REDIRECT_URI + "?returnTo=/groups/join/abc123");
    }

    @Test
    void successDropsAnOffSiteReturnToDestination() throws Exception {
        stubTokenCookies();
        MockHttpServletResponse saveResponse = new MockHttpServletResponse();
        MockHttpServletRequest callbackRequest =
                requestWithSavedAuthorizationRequest("https://evil.example.com", saveResponse);
        MockHttpServletResponse response = new MockHttpServletResponse();

        successHandler().onAuthenticationSuccess(callbackRequest, response, googleAuthentication());

        assertThat(response.getRedirectedUrl()).isEqualTo(REDIRECT_URI);
    }

    @Test
    void successDropsBackslashAndProtocolRelativeReturnToDestinations() throws Exception {
        for (String unsafeReturnTo : List.of("/\\evil.example.com", "//evil.example.com", "/\t/evil.example.com")) {
            stubTokenCookies();
            MockHttpServletResponse saveResponse = new MockHttpServletResponse();
            MockHttpServletRequest callbackRequest = requestWithSavedAuthorizationRequest(unsafeReturnTo, saveResponse);
            MockHttpServletResponse response = new MockHttpServletResponse();

            successHandler().onAuthenticationSuccess(callbackRequest, response, googleAuthentication());

            assertThat(response.getRedirectedUrl()).isEqualTo(REDIRECT_URI);
        }
    }

    @Test
    void successForATwoFactorAccountIssuesNoSessionAndSendsTheUserToTheCodeStep() throws Exception {
        User user = googleUser();
        user.setTwoFactorEnabled(true);
        when(jwtUtil.generateTwoFactorPendingToken(user)).thenReturn(PENDING_TOKEN);
        MockHttpServletResponse response = new MockHttpServletResponse();

        successHandler().onAuthenticationSuccess(new MockHttpServletRequest(), response, googleAuthentication(user));

        assertThat(response.getHeaders("Set-Cookie")).isEmpty();
        assertThat(response.getRedirectedUrl()).isEqualTo(FRONTEND_URL + "/login#twoFactorPendingToken=" + PENDING_TOKEN);
        verify(jwtUtil, never()).generateToken(any(User.class));
        verify(authService, never()).createAndSaveRefreshToken(any(User.class), anyBoolean());
    }

    @Test
    void successForATwoFactorAccountKeepsTheReturnToDestination() throws Exception {
        User user = googleUser();
        user.setTwoFactorEnabled(true);
        when(jwtUtil.generateTwoFactorPendingToken(user)).thenReturn(PENDING_TOKEN);
        MockHttpServletResponse saveResponse = new MockHttpServletResponse();
        MockHttpServletRequest callbackRequest =
                requestWithSavedAuthorizationRequest("/groups/join/abc123", saveResponse);
        MockHttpServletResponse response = new MockHttpServletResponse();

        successHandler().onAuthenticationSuccess(callbackRequest, response, googleAuthentication(user));

        assertThat(response.getRedirectedUrl())
                .isEqualTo(FRONTEND_URL + "/login?returnTo=/groups/join/abc123#twoFactorPendingToken=" + PENDING_TOKEN);
    }

    @Test
    void failureRedirectsWithAnErrorFlag() throws Exception {
        OAuth2AuthenticationFailureHandler handler = new OAuth2AuthenticationFailureHandler(mock(JwtUtil.class));
        ReflectionTestUtils.setField(handler, "redirectUri", REDIRECT_URI);
        MockHttpServletResponse response = new MockHttpServletResponse();

        handler.onAuthenticationFailure(
                new MockHttpServletRequest(), response,
                new OAuth2AuthenticationException(new OAuth2Error("access_denied")));

        assertThat(response.getRedirectedUrl()).isEqualTo(REDIRECT_URI + "?error=oauth2_failed");
    }

    @Test
    void failureForAnExistingPasswordAccountRedirectsWithItsOwnCode() throws Exception {
        OAuth2AuthenticationFailureHandler handler = new OAuth2AuthenticationFailureHandler(mock(JwtUtil.class));
        ReflectionTestUtils.setField(handler, "redirectUri", REDIRECT_URI);
        MockHttpServletResponse response = new MockHttpServletResponse();

        handler.onAuthenticationFailure(
                new MockHttpServletRequest(), response,
                new OAuth2AuthenticationException(new OAuth2Error(CustomOAuth2UserService.ACCOUNT_EXISTS_ERROR_CODE)));

        assertThat(response.getRedirectedUrl()).isEqualTo(REDIRECT_URI + "?error=account_exists");
    }

    @Test
    void failureWhileRegistrationIsPausedRedirectsWithItsOwnCode() throws Exception {
        OAuth2AuthenticationFailureHandler handler = new OAuth2AuthenticationFailureHandler(mock(JwtUtil.class));
        ReflectionTestUtils.setField(handler, "redirectUri", REDIRECT_URI);
        MockHttpServletResponse response = new MockHttpServletResponse();

        handler.onAuthenticationFailure(
                new MockHttpServletRequest(), response,
                new OAuth2AuthenticationException(
                        new OAuth2Error(CustomOAuth2UserService.REGISTRATION_PAUSED_ERROR_CODE)));

        assertThat(response.getRedirectedUrl()).isEqualTo(REDIRECT_URI + "?error=registration_paused");
    }

    @Test
    void aSuspendedAccountIsSentToLoginWithADataTokenInTheFragment() throws Exception {
        User user = new User();
        JwtUtil jwtUtil = mock(JwtUtil.class);
        when(jwtUtil.generateAccountDataToken(user)).thenReturn("data-token");

        assertThat(suspendedRedirect(jwtUtil, user))
                .isEqualTo(FRONTEND_URL + "/login?error=account_suspended#accountDataToken=data-token");
    }

    @Test
    void aSuspendedTwoFactorAccountGetsOnlyAPendingToken() throws Exception {
        User user = new User();
        user.setTwoFactorEnabled(true);
        JwtUtil jwtUtil = mock(JwtUtil.class);
        when(jwtUtil.generateSuspendedTwoFactorPendingToken(user)).thenReturn("pending-token");

        assertThat(suspendedRedirect(jwtUtil, user))
                .isEqualTo(FRONTEND_URL + "/login?error=account_suspended#suspendedTwoFactorToken=pending-token");
        verify(jwtUtil, never()).generateAccountDataToken(user);
    }

    private String suspendedRedirect(JwtUtil jwtUtil, User user) throws Exception {
        OAuth2AuthenticationFailureHandler handler = new OAuth2AuthenticationFailureHandler(jwtUtil);
        ReflectionTestUtils.setField(handler, "redirectUri", REDIRECT_URI);
        ReflectionTestUtils.setField(handler, "frontendUrl", FRONTEND_URL);
        MockHttpServletResponse response = new MockHttpServletResponse();

        handler.onAuthenticationFailure(
                new MockHttpServletRequest(), response, new SuspendedOAuth2AuthenticationException(user));

        return response.getRedirectedUrl();
    }
}
