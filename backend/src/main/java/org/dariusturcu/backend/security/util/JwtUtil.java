package org.dariusturcu.backend.security.util;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.MalformedJwtException;
import io.jsonwebtoken.security.Keys;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.security.UserPrincipal;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.SecretKey;
import java.time.Duration;
import java.util.Date;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;

@Component
public class JwtUtil {
    // Marks a token issued mid-login for a twoFactorEnabled account: narrowly scoped to
    // /auth/2fa/verify. validateToken refuses any token carrying this claim, so it never
    // authenticates a request anywhere a real access token is expected.
    private static final String TOKEN_TYPE_CLAIM = "tokenType";
    private static final String TWO_FACTOR_PENDING_TOKEN_TYPE = "two_factor_pending";
    // Issued only to a suspended account that proved its identity. Like the pending token, neither
    // authenticates a request; the data token is read solely by the export and deletion routes.
    private static final String ACCOUNT_DATA_TOKEN_TYPE = "account_data";
    private static final String SUSPENDED_TWO_FACTOR_PENDING_TOKEN_TYPE = "suspended_two_factor_pending";
    private static final long ACCOUNT_DATA_EXPIRATION_MILLIS = Duration.ofMinutes(10).toMillis();
    private static final String TOKEN_VERSION_CLAIM = "tokenVersion";
    private static final int MISSING_TOKEN_VERSION = -1;

    @Value("${jwt.secret}")
    private String secret;

    @Value("${jwt.expiration}")
    private Long expiration;

    @Value("${jwt.refresh-expiration}")
    private Long refreshExpiration;

    @Value("${jwt.refresh-expiration-remember-me}")
    private Long rememberedRefreshExpiration;

    @Value("${jwt.two-factor-pending-expiration}")
    private Long twoFactorPendingExpiration;

    public SecretKey getSigningKey() {
        return Keys.hmacShaKeyFor(secret.getBytes());
    }

    public Long extractUserId(String token) {
        String subject = extractClaim(token, Claims::getSubject);
        try {
            return Long.valueOf(subject);
        } catch (NumberFormatException exception) {
            throw new MalformedJwtException("Token subject is not a user id", exception);
        }
    }

    public int extractTokenVersion(String token) {
        Integer tokenVersion = extractClaim(token, claims -> claims.get(TOKEN_VERSION_CLAIM, Integer.class));
        return tokenVersion == null ? MISSING_TOKEN_VERSION : tokenVersion;
    }

    public Date extractExpiration(String token) {
        return extractClaim(token, Claims::getExpiration);
    }

    public <T> T extractClaim(String token, Function<Claims, T> claimsResolver) {
        final Claims claims = extractAllClaims(token);
        return claimsResolver.apply(claims);
    }

    private Claims extractAllClaims(String token) {
        return Jwts.parser()
                .verifyWith(getSigningKey())
                .build()
                .parseSignedClaims(token)
                .getPayload();
    }

    private Boolean isTokenExpired(String token) {
        return extractExpiration(token).before(new Date());
    }

    public String generateToken(User user) {
        return createToken(user, Map.of(), expiration);
    }

    private String createToken(User user, Map<String, Object> extraClaims, long lifetimeMillis) {
        return Jwts.builder()
                .claims(extraClaims)
                .claim(TOKEN_VERSION_CLAIM, user.getTokenVersion())
                .subject(String.valueOf(user.getId()))
                .issuedAt(new Date(System.currentTimeMillis()))
                .expiration(new Date(System.currentTimeMillis() + lifetimeMillis))
                .signWith(getSigningKey())
                .compact();
    }

    // Only a real access token authenticates a request. Access tokens carry no token-type
    // claim, so any token that does (the two-factor pending token) is refused here, which
    // covers both the HTTP filter and the STOMP CONNECT check. A token issued before the
    // account's token version was raised is refused as well, as is every token of a suspended account.
    public boolean validateToken(String token, UserPrincipal principal) {
        if (extractTokenType(token) != null) {
            return false;
        }
        User user = principal.getUser();
        return !user.isSuspended()
                && extractUserId(token).equals(user.getId())
                && extractTokenVersion(token) == user.getTokenVersion()
                && !isTokenExpired(token);
    }

    public String generateRefreshToken() {
        return UUID.randomUUID().toString();
    }

    public String generateTwoFactorPendingToken(User user) {
        return createToken(user, Map.of(TOKEN_TYPE_CLAIM, TWO_FACTOR_PENDING_TOKEN_TYPE), twoFactorPendingExpiration);
    }

    public String generateAccountDataToken(User user) {
        return createToken(user, Map.of(TOKEN_TYPE_CLAIM, ACCOUNT_DATA_TOKEN_TYPE), ACCOUNT_DATA_EXPIRATION_MILLIS);
    }

    public String generateSuspendedTwoFactorPendingToken(User user) {
        return createToken(user, Map.of(TOKEN_TYPE_CLAIM, SUSPENDED_TWO_FACTOR_PENDING_TOKEN_TYPE),
                twoFactorPendingExpiration);
    }

    public boolean isAccountDataToken(String token) {
        return ACCOUNT_DATA_TOKEN_TYPE.equals(extractTokenType(token));
    }

    public boolean isSuspendedTwoFactorPendingToken(String token) {
        return SUSPENDED_TWO_FACTOR_PENDING_TOKEN_TYPE.equals(extractTokenType(token));
    }

    private String extractTokenType(String token) {
        return extractClaim(token, claims -> claims.get(TOKEN_TYPE_CLAIM, String.class));
    }

    // Throws io.jsonwebtoken.JwtException (including ExpiredJwtException) for a malformed,
    // tampered, or expired token, same as every other extractClaim caller relies on.
    public boolean isTwoFactorPendingToken(String token) {
        return TWO_FACTOR_PENDING_TOKEN_TYPE.equals(extractTokenType(token));
    }

    public long getExpirationSeconds() {
        return expiration / 1000;
    }

    public long getRefreshExpirationSeconds() {
        return refreshExpiration / 1000;
    }

    public long getRememberedRefreshExpirationSeconds() {
        return rememberedRefreshExpiration / 1000;
    }

    public long getRefreshExpiration() {
        return refreshExpiration;
    }
}
