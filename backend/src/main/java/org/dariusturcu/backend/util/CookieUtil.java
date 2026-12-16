package org.dariusturcu.backend.util;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;

import java.util.Arrays;
import java.util.Optional;

@Component
public class CookieUtil {
    public static final String SESSION_HINT_COOKIE_NAME = "session_hint";
    private static final String SESSION_HINT_COOKIE_VALUE = "1";
    public static final String REFRESH_TOKEN_COOKIE_NAME = "refresh_token";
    // Covers both /auth/refresh and /auth/logout.
    public static final String REFRESH_TOKEN_COOKIE_PATH = "/auth";
    // Earlier releases scoped the refresh cookie to this path; the browser keeps it until deleted.
    public static final String LEGACY_REFRESH_TOKEN_COOKIE_PATH = "/auth/refresh";
    private static final String PRODUCTION_SAME_SITE = "Lax";
    private static final String DEVELOPMENT_SAME_SITE = "Strict";

    @Value("${app.env}")
    private String appEnv;

    @Value("${app.cookie-domain:}")
    private String cookieDomain = "";

    public ResponseCookie createCookie(
            String token,
            long maxAgeSeconds,
            String name,
            String path
    ) {
        boolean isProduction = appEnv.equals("prod");
        ResponseCookie.ResponseCookieBuilder cookie = ResponseCookie.from(name, token)
                .httpOnly(true)
                .secure(isProduction)
                .sameSite(isProduction ? PRODUCTION_SAME_SITE : DEVELOPMENT_SAME_SITE)
                .path(path)
                .maxAge(maxAgeSeconds);
        if (!cookieDomain.isBlank()) {
            cookie.domain(cookieDomain);
        }
        return cookie.build();
    }

    public ResponseCookie createAccessTokenCookie(String token, long maxAgeSeconds) {
        return createCookie(token, maxAgeSeconds, "access_token", "/");
    }

    public ResponseCookie createRefreshTokenCookie(String token, long maxAgeSeconds) {
        return createCookie(token, maxAgeSeconds, REFRESH_TOKEN_COOKIE_NAME, REFRESH_TOKEN_COOKIE_PATH);
    }

    public ResponseCookie deleteLegacyRefreshTokenCookie() {
        return deleteCookie(REFRESH_TOKEN_COOKIE_NAME, LEGACY_REFRESH_TOKEN_COOKIE_PATH);
    }

    // Path=/ session indicator mirroring refresh_token lifetime without carrying credentials.
    public ResponseCookie createSessionHintCookie(long maxAgeSeconds) {
        return createCookie(SESSION_HINT_COOKIE_VALUE, maxAgeSeconds, SESSION_HINT_COOKIE_NAME, "/");
    }

    public ResponseCookie deleteCookie(String name, String path) {
        return createCookie("", 0, name, path);
    }

    public Optional<String> extractFromCookies(HttpServletRequest request, String name) {
        if (request.getCookies() == null) return Optional.empty();
        return Arrays.stream(request.getCookies())
                .filter(cookie -> name.equals(cookie.getName()))
                .map(Cookie::getValue)
                .findFirst();
    }
}
