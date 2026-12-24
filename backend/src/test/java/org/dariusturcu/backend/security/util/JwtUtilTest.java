package org.dariusturcu.backend.security.util;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.security.UserPrincipal;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.security.KeyPair;
import java.util.function.Function;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class JwtUtilTest {

    private static final Long USER_ID = 42L;
    private static final long LIFETIME_MILLIS = 900_000L;

    private final JwtUtil jwtUtil = new JwtUtil();
    private final User user = new User();

    @BeforeEach
    void setUp() {
        ReflectionTestUtils.setField(jwtUtil, "secret", "jwt-util-test-secret-of-sufficient-length");
        ReflectionTestUtils.setField(jwtUtil, "expiration", LIFETIME_MILLIS);
        user.setId(USER_ID);
        user.setEmail("player@example.test");
        user.setRole(Role.USER);
    }

    @Test
    void theSubjectIsTheUserIdAndNoClaimHoldsTheEmail() {
        String token = jwtUtil.generateToken(user);

        assertThat(jwtUtil.extractClaim(token, Claims::getSubject)).isEqualTo(String.valueOf(USER_ID));
        Function<Claims, Boolean> holdsEmail = claims -> claims.values().contains(user.getEmail());
        assertThat(jwtUtil.extractClaim(token, holdsEmail)).isFalse();
    }

    @Test
    void aCompressedEncryptedTokenIsRejected() {
        KeyPair keyPair = Jwts.SIG.RS256.keyPair().build();
        String encryptedToken = Jwts.builder()
                .subject(String.valueOf(USER_ID))
                .compressWith(Jwts.ZIP.DEF)
                .encryptWith(keyPair.getPublic(), Jwts.KEY.RSA_OAEP_256, Jwts.ENC.A256GCM)
                .compact();

        assertThatThrownBy(() -> jwtUtil.extractClaim(encryptedToken, Claims::getSubject))
                .isInstanceOf(JwtException.class);
    }

    @Test
    void raisingTheTokenVersionEndsAnIssuedToken() {
        String token = jwtUtil.generateToken(user);
        assertThat(jwtUtil.validateToken(token, new UserPrincipal(user))).isTrue();

        user.setTokenVersion(user.getTokenVersion() + 1);

        assertThat(jwtUtil.validateToken(token, new UserPrincipal(user))).isFalse();
    }
}
