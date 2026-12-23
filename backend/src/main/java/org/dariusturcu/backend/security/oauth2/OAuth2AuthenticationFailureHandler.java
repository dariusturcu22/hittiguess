package org.dariusturcu.backend.security.oauth2;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.security.util.JwtUtil;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.web.authentication.SimpleUrlAuthenticationFailureHandler;
import org.springframework.stereotype.Component;
import org.springframework.web.util.UriComponentsBuilder;

import java.io.IOException;
import java.util.Set;

@Slf4j
@Component
public class OAuth2AuthenticationFailureHandler extends SimpleUrlAuthenticationFailureHandler {
    private static final String GENERIC_FAILURE_CODE = "oauth2_failed";
    private static final Set<String> REPORTED_FAILURE_CODES = Set.of(
            CustomOAuth2UserService.ACCOUNT_EXISTS_ERROR_CODE,
            CustomOAuth2UserService.REGISTRATION_PAUSED_ERROR_CODE,
            CustomOAuth2UserService.ACCOUNT_SUSPENDED_ERROR_CODE);

    private static final String LOGIN_PATH = "/login";
    private static final String ACCOUNT_DATA_FRAGMENT_PARAMETER = "accountDataToken";
    private static final String TWO_FACTOR_PENDING_FRAGMENT_PARAMETER = "suspendedTwoFactorToken";

    private final JwtUtil jwtUtil;

    public OAuth2AuthenticationFailureHandler(JwtUtil jwtUtil) {
        this.jwtUtil = jwtUtil;
    }

    @Value("${frontend.url}")
    private String frontendUrl;

    @Value("${app.oauth2.redirect-uri}")
    private String redirectUri;

    @Override
    public void onAuthenticationFailure(
            HttpServletRequest request,
            HttpServletResponse response,
            AuthenticationException exception)
            throws IOException {

        String failureCode = failureCodeFor(exception);
        log.warn("OAuth2 sign-in failed: {} ({})", failureCode, exception.getClass().getSimpleName());

        String targetUrl = exception instanceof SuspendedOAuth2AuthenticationException suspended
                ? suspendedAccountUrl(suspended.getUser(), failureCode)
                : UriComponentsBuilder.fromUriString(redirectUri)
                        .queryParam("error", failureCode)
                        .build()
                        .toUriString();

        getRedirectStrategy().sendRedirect(request, response, targetUrl);
    }

    // The account proved its identity, so it may still export or delete its data. The token
    // travels in the URL fragment, which browsers never send to a server.
    private String suspendedAccountUrl(User user, String failureCode) {
        String fragment = user.isTwoFactorEnabled()
                ? TWO_FACTOR_PENDING_FRAGMENT_PARAMETER + "=" + jwtUtil.generateSuspendedTwoFactorPendingToken(user)
                : ACCOUNT_DATA_FRAGMENT_PARAMETER + "=" + jwtUtil.generateAccountDataToken(user);
        return UriComponentsBuilder.fromUriString(frontendUrl + LOGIN_PATH)
                .queryParam("error", failureCode)
                .fragment(fragment)
                .build()
                .toUriString();
    }

    private String failureCodeFor(AuthenticationException exception) {
        if (exception instanceof OAuth2AuthenticationException oAuth2Exception
                && REPORTED_FAILURE_CODES.contains(oAuth2Exception.getError().getErrorCode())) {
            return oAuth2Exception.getError().getErrorCode();
        }
        return GENERIC_FAILURE_CODE;
    }
}
