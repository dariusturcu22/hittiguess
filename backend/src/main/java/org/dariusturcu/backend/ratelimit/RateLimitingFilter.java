package org.dariusturcu.backend.ratelimit;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.NonNull;
import org.dariusturcu.backend.config.EnvironmentGuard;
import org.dariusturcu.backend.config.SecurityConfig;
import org.dariusturcu.backend.exception.ErrorResponse;
import org.dariusturcu.backend.model.group.Group;
import org.dariusturcu.backend.security.UserPrincipal;
import org.dariusturcu.backend.util.RequestPaths;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.util.AntPathMatcher;
import org.springframework.web.filter.OncePerRequestFilter;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/** Per-IP and per-user rate limiting over normalized paths; auth endpoints use isolated per-IP buckets. */
@Component
public class RateLimitingFilter extends OncePerRequestFilter {

    private static final Duration RATE_LIMIT_WINDOW = Duration.ofMinutes(1);
    private static final int GENERAL_MAX_REQUESTS_PER_WINDOW = 60;
    private static final int LOGIN_MAX_REQUESTS_PER_WINDOW = 10;
    private static final int REGISTER_MAX_REQUESTS_PER_WINDOW = 5;
    private static final int EMAIL_SENDING_MAX_REQUESTS_PER_WINDOW = 3;
    private static final int TOKEN_SUBMISSION_MAX_REQUESTS_PER_WINDOW = 10;
    private static final int SONG_AND_IMPORT_MAX_REQUESTS_PER_WINDOW = 10;
    private static final int REPORT_MAX_REQUESTS_PER_WINDOW = 5;
    private static final int AVATAR_UPLOAD_MAX_REQUESTS_PER_WINDOW = 5;
    private static final int TWO_FACTOR_MANAGEMENT_MAX_REQUESTS_PER_WINDOW = 5;
    private static final int PLAYLIST_EXPORT_MAX_REQUESTS_PER_WINDOW = 10;
    // Guests at one party share an address, so the allowance is for a full room.
    private static final int GUEST_ENTRY_MAX_REQUESTS_PER_MEMBER = 10;
    private static final int GUEST_ENTRY_MAX_REQUESTS_PER_WINDOW =
            Group.MAX_ROOM_MEMBERS * GUEST_ENTRY_MAX_REQUESTS_PER_MEMBER;
    // Players whose login expired are known only by their shared address until they renew it.
    private static final int LOGIN_RENEWAL_MAX_REQUESTS_PER_MEMBER = 10;
    private static final int LOGIN_RENEWAL_MAX_REQUESTS_PER_WINDOW =
            Group.MAX_ROOM_MEMBERS * LOGIN_RENEWAL_MAX_REQUESTS_PER_MEMBER;
    private static final int EXPIRED_LOGIN_MAX_REQUESTS_PER_WINDOW =
            Group.MAX_ROOM_MEMBERS * GENERAL_MAX_REQUESTS_PER_WINDOW;

    private static final Map<String, Integer> AUTH_PATH_LIMITS = Map.ofEntries(
            Map.entry("/auth/login", LOGIN_MAX_REQUESTS_PER_WINDOW),
            Map.entry("/auth/register", REGISTER_MAX_REQUESTS_PER_WINDOW),
            Map.entry("/auth/refresh", LOGIN_RENEWAL_MAX_REQUESTS_PER_WINDOW),
            Map.entry("/auth/resend-verification", EMAIL_SENDING_MAX_REQUESTS_PER_WINDOW),
            Map.entry("/auth/password-reset/request", EMAIL_SENDING_MAX_REQUESTS_PER_WINDOW),
            Map.entry("/auth/password-reset/confirm", TOKEN_SUBMISSION_MAX_REQUESTS_PER_WINDOW),
            Map.entry("/auth/verify-email", TOKEN_SUBMISSION_MAX_REQUESTS_PER_WINDOW),
            Map.entry("/auth/2fa/verify", TOKEN_SUBMISSION_MAX_REQUESTS_PER_WINDOW),
            Map.entry("/auth/suspended/sign-in", LOGIN_MAX_REQUESTS_PER_WINDOW),
            Map.entry("/auth/suspended/2fa", TOKEN_SUBMISSION_MAX_REQUESTS_PER_WINDOW),
            Map.entry("/auth/suspended/export", TOKEN_SUBMISSION_MAX_REQUESTS_PER_WINDOW),
            Map.entry("/auth/suspended/delete", TOKEN_SUBMISSION_MAX_REQUESTS_PER_WINDOW)
    );

    private static final List<String> SONG_AND_IMPORT_POST_PATH_PATTERNS = List.of(
            "/api/playlists/*/songs",
            "/api/playlists/*/imports",
            "/api/playlists/*/import-jobs",
            "/api/bulk-import",
            "/api/bulk-import/expand"
    );

    private static final String METADATA_LOOKUP_PATH = "/api/metadata/song";

    private static final List<String> REPORT_PATH_PATTERNS = List.of(
            "/api/songs/*/reports",
            "/api/songs/*/confirmations",
            "/api/playlists/*/reports",
            "/api/users/*/reports",
            "/api/groups/*/chat/messages/*/reports"
    );

    private static final List<String> TWO_FACTOR_MANAGEMENT_PATHS = List.of(
            "/auth/2fa/confirm",
            "/auth/2fa/disable"
    );

    private static final String PLAYLIST_EXPORT_PATH_PATTERN = "/api/playlists/*/export/*";

    // Wrong codes have their own limit in JoinCodeGuard, and a restore token is too long to guess.
    private static final List<String> GUEST_ENTRY_PATHS = List.of(
            "/api/guest/check-code",
            "/api/guest/join",
            "/api/guest/restore"
    );

    private static final String LIVENESS_PATH = "/actuator/health/liveness";
    private static final String PICTURE_PATH_PATTERN = "/api/users/*/avatar";
    private static final String AVATAR_UPLOAD_PATH = "/api/users/me/avatar";
    private static final String DEVELOPMENT_ENVIRONMENT = "dev";
    private static final String RATE_LIMIT_EXCEEDED_MESSAGE = "Too many requests, try again later";

    private final ObjectMapper objectMapper;
    private final ClientAddressDiagnostics clientAddressDiagnostics;
    private final AntPathMatcher pathMatcher = new AntPathMatcher();

    private final RateLimiterRegistry generalLimiter =
            new RateLimiterRegistry(GENERAL_MAX_REQUESTS_PER_WINDOW, RATE_LIMIT_WINDOW);
    private final Map<String, RateLimiterRegistry> authEndpointLimiters = buildAuthEndpointLimiters();
    private final RateLimiterRegistry songAndImportLimiter =
            new RateLimiterRegistry(SONG_AND_IMPORT_MAX_REQUESTS_PER_WINDOW, RATE_LIMIT_WINDOW);
    private final RateLimiterRegistry reportLimiter =
            new RateLimiterRegistry(REPORT_MAX_REQUESTS_PER_WINDOW, RATE_LIMIT_WINDOW);
    private final RateLimiterRegistry avatarUploadLimiter =
            new RateLimiterRegistry(AVATAR_UPLOAD_MAX_REQUESTS_PER_WINDOW, RATE_LIMIT_WINDOW);

    private final RateLimiterRegistry twoFactorManagementLimiter =
            new RateLimiterRegistry(TWO_FACTOR_MANAGEMENT_MAX_REQUESTS_PER_WINDOW, RATE_LIMIT_WINDOW);
    private final RateLimiterRegistry playlistExportLimiter =
            new RateLimiterRegistry(PLAYLIST_EXPORT_MAX_REQUESTS_PER_WINDOW, RATE_LIMIT_WINDOW);

    private final RateLimiterRegistry guestEntryLimiter =
            new RateLimiterRegistry(GUEST_ENTRY_MAX_REQUESTS_PER_WINDOW, RATE_LIMIT_WINDOW);
    private final RateLimiterRegistry expiredLoginLimiter =
            new RateLimiterRegistry(EXPIRED_LOGIN_MAX_REQUESTS_PER_WINDOW, RATE_LIMIT_WINDOW);

    @Autowired
    public RateLimitingFilter(ObjectMapper objectMapper, @Value("${app.env:dev}") String applicationEnvironment) {
        this.objectMapper = objectMapper;
        this.clientAddressDiagnostics =
                new ClientAddressDiagnostics(EnvironmentGuard.PRODUCTION_PROFILE.equals(applicationEnvironment));
    }

    public RateLimitingFilter(ObjectMapper objectMapper) {
        this(objectMapper, DEVELOPMENT_ENVIRONMENT);
    }

    private static Map<String, RateLimiterRegistry> buildAuthEndpointLimiters() {
        Map<String, RateLimiterRegistry> limitersByPath = new HashMap<>();
        AUTH_PATH_LIMITS.forEach((path, maxRequests) ->
                limitersByPath.put(path, new RateLimiterRegistry(maxRequests, RATE_LIMIT_WINDOW)));
        return Map.copyOf(limitersByPath);
    }

    // Every waiting phone asks this address while the server starts, and the answer costs nothing.
    @Override
    protected boolean shouldNotFilter(@NonNull HttpServletRequest request) {
        return "GET".equalsIgnoreCase(request.getMethod()) && LIVENESS_PATH.equals(RequestPaths.normalizedPath(request));
    }

    @Override
    protected void doFilterInternal(
            @NonNull HttpServletRequest request,
            @NonNull HttpServletResponse response,
            @NonNull FilterChain filterChain
    ) throws ServletException, IOException {
        clientAddressDiagnostics.inspect(request);
        String requestUri = RequestPaths.normalizedPath(request);
        String method = request.getMethod();

        RateLimiterRegistry limiter;
        String rateLimitKey;

        if (authEndpointLimiters.containsKey(requestUri)) {
            limiter = authEndpointLimiters.get(requestUri);
            rateLimitKey = "auth:" + clientIpAddress(request);
        } else if (isSongOrImportRequest(method, requestUri)) {
            limiter = songAndImportLimiter;
            rateLimitKey = "song-import:" + clientIdentityKey(request);
        } else if ("POST".equalsIgnoreCase(method) && TWO_FACTOR_MANAGEMENT_PATHS.contains(requestUri)) {
            limiter = twoFactorManagementLimiter;
            rateLimitKey = "two-factor-management:" + clientIdentityKey(request);
        } else if ("GET".equalsIgnoreCase(method) && pathMatcher.match(PLAYLIST_EXPORT_PATH_PATTERN, requestUri)) {
            limiter = playlistExportLimiter;
            rateLimitKey = "playlist-export:" + clientIdentityKey(request);
        } else if ("POST".equalsIgnoreCase(method) && matchesAny(requestUri, REPORT_PATH_PATTERNS)) {
            limiter = reportLimiter;
            rateLimitKey = "report:" + clientIdentityKey(request);
        } else if ("PUT".equalsIgnoreCase(method) && AVATAR_UPLOAD_PATH.equals(requestUri)) {
            limiter = avatarUploadLimiter;
            rateLimitKey = "avatar:" + clientIdentityKey(request);
        } else if ("POST".equalsIgnoreCase(method) && GUEST_ENTRY_PATHS.contains(requestUri)) {
            limiter = guestEntryLimiter;
            rateLimitKey = "guest-entry:" + clientIpAddress(request);
        } else if (!isSignedIn() && isOpenToExpiredLogin(method, requestUri)) {
            limiter = expiredLoginLimiter;
            rateLimitKey = "expired-login:" + clientIpAddress(request);
        } else {
            limiter = generalLimiter;
            rateLimitKey = "general:" + clientIdentityKey(request);
        }

        if (!limiter.tryConsume(rateLimitKey)) {
            writeRateLimitExceededResponse(response);
            return;
        }

        filterChain.doFilter(request, response);
    }

    // Without a login these requests get a refusal or a picture, never data that is worth guessing for.
    private boolean isOpenToExpiredLogin(String method, String requestUri) {
        return !matchesAny(requestUri, SecurityConfig.PUBLIC_ALLOW_LIST)
                || ("GET".equalsIgnoreCase(method) && pathMatcher.match(PICTURE_PATH_PATTERN, requestUri));
    }

    private boolean isSongOrImportRequest(String method, String requestUri) {
        return ("POST".equalsIgnoreCase(method) && matchesAny(requestUri, SONG_AND_IMPORT_POST_PATH_PATTERNS))
                || ("POST".equalsIgnoreCase(method) && METADATA_LOOKUP_PATH.equals(requestUri));
    }

    private boolean matchesAny(String requestUri, List<String> patterns) {
        for (String pattern : patterns) {
            if (pathMatcher.match(pattern, requestUri)) {
                return true;
            }
        }
        return false;
    }

    private String clientIdentityKey(HttpServletRequest request) {
        return signedInUser()
                .map(userPrincipal -> "user:" + userPrincipal.getUser().getId())
                .orElseGet(() -> "ip:" + clientIpAddress(request));
    }

    private boolean isSignedIn() {
        return signedInUser().isPresent();
    }

    private Optional<UserPrincipal> signedInUser() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        return authentication != null && authentication.isAuthenticated()
                && authentication.getPrincipal() instanceof UserPrincipal userPrincipal
                ? Optional.of(userPrincipal)
                : Optional.empty();
    }

    // Relies on Tomcat's RemoteIpValve (server.forward-headers-strategy=native) to populate remoteAddr safely.
    private String clientIpAddress(HttpServletRequest request) {
        return ClientAddressKey.of(request.getRemoteAddr());
    }

    private void writeRateLimitExceededResponse(HttpServletResponse response) throws IOException {
        response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
        response.setContentType("application/json");
        ErrorResponse errorResponse = new ErrorResponse(
                HttpStatus.TOO_MANY_REQUESTS.value(),
                RATE_LIMIT_EXCEEDED_MESSAGE,
                LocalDateTime.now()
        );
        objectMapper.writeValue(response.getWriter(), errorResponse);
    }
}
