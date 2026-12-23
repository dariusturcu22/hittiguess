package org.dariusturcu.backend.security.oauth2;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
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

        String targetUrl = UriComponentsBuilder.fromUriString(redirectUri)
                .queryParam("error", failureCode)
                .build()
                .toUriString();

        getRedirectStrategy().sendRedirect(request, response, targetUrl);
    }

    private String failureCodeFor(AuthenticationException exception) {
        if (exception instanceof OAuth2AuthenticationException oAuth2Exception
                && REPORTED_FAILURE_CODES.contains(oAuth2Exception.getError().getErrorCode())) {
            return oAuth2Exception.getError().getErrorCode();
        }
        return GENERIC_FAILURE_CODE;
    }
}
