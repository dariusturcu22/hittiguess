package org.dariusturcu.backend.service;

import org.dariusturcu.backend.model.PasswordResetToken;
import org.dariusturcu.backend.model.RefreshToken;
import org.dariusturcu.backend.model.auth.AuthResult;
import org.dariusturcu.backend.model.user.AuthProvider;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.EmailVerificationTokenRepository;
import org.dariusturcu.backend.repository.PasswordResetTokenRepository;
import org.dariusturcu.backend.repository.RefreshTokenRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.util.JwtUtil;
import org.dariusturcu.backend.security.util.TokenHasher;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.persistence.autoconfigure.EntityScan;
import org.springframework.boot.security.oauth2.client.autoconfigure.OAuth2ClientAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.web.server.ResponseStatusException;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;

@Testcontainers
@SpringBootTest(classes = RefreshTokenPerDeviceIntegrationTest.JpaTestConfig.class)
class RefreshTokenPerDeviceIntegrationTest {

    private static final int MAX_REFRESH_TOKENS_PER_USER = 10;
    private static final int MAX_UNUSED_RENEWALS_PER_DEVICE = 5;
    private static final long REUSE_GRACE_SECONDS = 10;
    private static final int CONCURRENT_REFRESH_COUNT = 4;
    private static final long CONCURRENT_REFRESH_TIMEOUT_SECONDS = 30;
    private static final long EXPIRED_SECONDS_AGO = 60;
    private static final long PASSWORD_RESET_LIFETIME_SECONDS = 600;
    private static final AtomicInteger USER_SEQUENCE = new AtomicInteger();

    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("pgvector/pgvector:pg18");

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
        registry.add("jwt.secret", () -> "integration-test-jwt-secret-integration-test-jwt-secret");
        registry.add("frontend.url", () -> "http://localhost:3000");
    }

    @Configuration
    @EnableAutoConfiguration(exclude = OAuth2ClientAutoConfiguration.class)
    @EntityScan("org.dariusturcu.backend.model")
    @EnableJpaRepositories(basePackageClasses = {UserRepository.class, RefreshTokenRepository.class})
    @Import(JwtUtil.class)
    static class JpaTestConfig {

        @Bean
        PasswordEncoder passwordEncoder() {
            return new BCryptPasswordEncoder(4);
        }

        @Bean
        AuthService authService(UserRepository userRepository, RefreshTokenRepository refreshTokenRepository,
                                EmailVerificationTokenRepository emailVerificationTokenRepository,
                                PasswordResetTokenRepository passwordResetTokenRepository,
                                PasswordEncoder passwordEncoder, JwtUtil jwtUtil) {
            return new AuthService(userRepository, refreshTokenRepository, emailVerificationTokenRepository,
                    passwordResetTokenRepository, passwordEncoder, jwtUtil, mock(AuthenticationManager.class),
                    mock(EmailService.class), mock(TwoFactorService.class), mock(LoginAttemptService.class),
                    mock(ApplicationEventPublisher.class));
        }
    }

    @Autowired
    private AuthService authService;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private RefreshTokenRepository refreshTokenRepository;

    @Autowired
    private PasswordResetTokenRepository passwordResetTokenRepository;

    @AfterEach
    void clearDatabase() {
        passwordResetTokenRepository.deleteAll();
        refreshTokenRepository.deleteAll();
        userRepository.deleteAll();
    }

    @Test
    void twoDevicesBothStaySignedIn() {
        User user = persistUser();
        String phoneToken = authService.createAndSaveRefreshToken(user, false);
        String browserToken = authService.createAndSaveRefreshToken(user, true);

        assertThat(refreshTokenRepository.findByUserOrderByCreatedAtAscIdAsc(user)).hasSize(2);
        AuthResult phoneResult = authService.refreshTokens(phoneToken);
        AuthResult browserResult = authService.refreshTokens(browserToken);

        assertThat(phoneResult.rememberMe()).isFalse();
        assertThat(browserResult.rememberMe()).isTrue();
        assertThat(authService.refreshTokens(phoneResult.refreshToken()).refreshToken()).isNotBlank();
        assertThat(authService.refreshTokens(browserResult.refreshToken()).refreshToken()).isNotBlank();
    }

    @Test
    void refreshingOneDeviceLeavesTheOtherDeviceTokenUntouched() {
        User user = persistUser();
        String phoneToken = authService.createAndSaveRefreshToken(user, false);
        String browserToken = authService.createAndSaveRefreshToken(user, false);
        Instant browserExpiry = findStoredToken(browserToken).getExpiresAt();

        authService.refreshTokens(phoneToken);

        assertThat(findStoredToken(browserToken).getExpiresAt()).isEqualTo(browserExpiry);
    }

    @Test
    void logoutEndsOnlyTheDeviceThatLoggedOut() {
        User user = persistUser();
        String phoneToken = authService.createAndSaveRefreshToken(user, false);
        String browserToken = authService.createAndSaveRefreshToken(user, false);

        authService.revokeRefreshToken(phoneToken);

        assertThatThrownBy(() -> authService.refreshTokens(phoneToken)).isInstanceOf(ResponseStatusException.class);
        assertThat(authService.refreshTokens(browserToken).refreshToken()).isNotBlank();
    }

    @Test
    void concurrentRefreshWithTheSameTokenSucceeds() throws Exception {
        User user = persistUser();
        String deviceToken = authService.createAndSaveRefreshToken(user, false);
        CountDownLatch startSignal = new CountDownLatch(1);
        ExecutorService executor = Executors.newFixedThreadPool(CONCURRENT_REFRESH_COUNT);
        try {
            List<Future<AuthResult>> refreshResults = new ArrayList<>();
            for (int attempt = 0; attempt < CONCURRENT_REFRESH_COUNT; attempt++) {
                Callable<AuthResult> refreshCall = () -> {
                    startSignal.await();
                    return authService.refreshTokens(deviceToken);
                };
                refreshResults.add(executor.submit(refreshCall));
            }
            startSignal.countDown();

            for (Future<AuthResult> refreshResult : refreshResults) {
                AuthResult result = refreshResult.get(CONCURRENT_REFRESH_TIMEOUT_SECONDS, TimeUnit.SECONDS);
                assertThat(authService.refreshTokens(result.refreshToken()).refreshToken()).isNotBlank();
            }
        } finally {
            executor.shutdownNow();
        }
    }

    @Test
    void aLostRenewalKeepsTheDeviceSignedIn() {
        User user = persistUser();
        String deviceToken = authService.createAndSaveRefreshToken(user, true);
        Instant deviceTokenExpiry = findStoredToken(deviceToken).getExpiresAt();

        authService.refreshTokens(deviceToken);

        assertThat(findStoredToken(deviceToken).getExpiresAt()).isEqualTo(deviceTokenExpiry);
        assertThat(authService.refreshTokens(deviceToken).rememberMe()).isTrue();
    }

    @Test
    void usingTheNewTokenEndsTheOldOneAfterTheGraceWindow() {
        User user = persistUser();
        String deviceToken = authService.createAndSaveRefreshToken(user, false);
        AuthResult renewal = authService.refreshTokens(deviceToken);

        authService.refreshTokens(renewal.refreshToken());

        assertThat(findStoredToken(deviceToken).getExpiresAt())
                .isBeforeOrEqualTo(Instant.now().plusSeconds(REUSE_GRACE_SECONDS));
    }

    @Test
    void logoutEndsEveryOpenRenewalOfTheDevice() {
        User user = persistUser();
        String deviceToken = authService.createAndSaveRefreshToken(user, false);
        AuthResult lostRenewal = authService.refreshTokens(deviceToken);
        AuthResult receivedRenewal = authService.refreshTokens(deviceToken);

        authService.revokeRefreshToken(receivedRenewal.refreshToken());

        for (String token : List.of(deviceToken, lostRenewal.refreshToken(), receivedRenewal.refreshToken())) {
            assertThatThrownBy(() -> authService.refreshTokens(token)).isInstanceOf(ResponseStatusException.class);
        }
    }

    @Test
    void repeatedLostRenewalsStayBoundedAndLeaveOtherDevicesSignedIn() {
        User user = persistUser();
        String otherDeviceToken = authService.createAndSaveRefreshToken(user, false);
        String deviceToken = authService.createAndSaveRefreshToken(user, false);

        for (int renewal = 0; renewal < MAX_REFRESH_TOKENS_PER_USER * 2; renewal++) {
            authService.refreshTokens(deviceToken);
        }

        int deviceTokenAndOtherDevice = 2;
        assertThat(refreshTokenRepository.findByUserOrderByCreatedAtAscIdAsc(user))
                .hasSize(MAX_UNUSED_RENEWALS_PER_DEVICE + deviceTokenAndOtherDevice);
        assertThat(authService.refreshTokens(otherDeviceToken).refreshToken()).isNotBlank();
        assertThat(authService.refreshTokens(deviceToken).refreshToken()).isNotBlank();
    }

    @Test
    void reusingARotatedTokenAfterTheGraceWindowIsRejected() {
        User user = persistUser();
        String deviceToken = authService.createAndSaveRefreshToken(user, false);
        AuthResult rotated = authService.refreshTokens(deviceToken);

        RefreshToken rotatedRow = findStoredToken(deviceToken);
        rotatedRow.setExpiresAt(Instant.now().minusSeconds(EXPIRED_SECONDS_AGO));
        refreshTokenRepository.save(rotatedRow);

        assertThatThrownBy(() -> authService.refreshTokens(deviceToken)).isInstanceOf(ResponseStatusException.class);
        assertThat(authService.refreshTokens(rotated.refreshToken()).refreshToken()).isNotBlank();
    }

    @Test
    void passwordResetEndsEverySessionOfTheUser() {
        User user = persistUser();
        User otherUser = persistUser();
        String phoneToken = authService.createAndSaveRefreshToken(user, false);
        String browserToken = authService.createAndSaveRefreshToken(user, true);
        String otherUserToken = authService.createAndSaveRefreshToken(otherUser, false);
        String rawResetToken = "reset-token-" + user.getId();
        PasswordResetToken resetToken = new PasswordResetToken();
        resetToken.setUser(user);
        resetToken.setToken(TokenHasher.hash(rawResetToken));
        resetToken.setExpiresAt(Instant.now().plusSeconds(PASSWORD_RESET_LIFETIME_SECONDS));
        passwordResetTokenRepository.save(resetToken);

        authService.confirmPasswordReset(rawResetToken, "new-password123");

        assertThat(refreshTokenRepository.findByUserOrderByCreatedAtAscIdAsc(user)).isEmpty();
        assertThatThrownBy(() -> authService.refreshTokens(phoneToken)).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> authService.refreshTokens(browserToken)).isInstanceOf(ResponseStatusException.class);
        assertThat(authService.refreshTokens(otherUserToken).refreshToken()).isNotBlank();
    }

    @Test
    void passingTheCapRemovesTheOldestTokensFirst() {
        User user = persistUser();
        List<String> issuedTokens = new ArrayList<>();
        for (int device = 0; device < MAX_REFRESH_TOKENS_PER_USER + 2; device++) {
            issuedTokens.add(authService.createAndSaveRefreshToken(user, false));
        }

        assertThat(refreshTokenRepository.findByUserOrderByCreatedAtAscIdAsc(user))
                .hasSize(MAX_REFRESH_TOKENS_PER_USER);
        String oldestToken = issuedTokens.getFirst();
        String newestToken = issuedTokens.getLast();
        assertThatThrownBy(() -> authService.refreshTokens(oldestToken)).isInstanceOf(ResponseStatusException.class);
        assertThat(authService.refreshTokens(newestToken).refreshToken()).isNotBlank();
    }

    @Test
    void refreshingAtTheCapKeepsEveryDeviceSignedIn() {
        User user = persistUser();
        List<String> deviceTokens = new ArrayList<>();
        for (int device = 0; device < MAX_REFRESH_TOKENS_PER_USER; device++) {
            deviceTokens.add(authService.createAndSaveRefreshToken(user, false));
        }
        String oldestToken = deviceTokens.getFirst();
        String newestToken = deviceTokens.getLast();

        authService.refreshTokens(newestToken);

        assertThat(authService.refreshTokens(oldestToken).refreshToken()).isNotBlank();
    }

    @Test
    void anotherLoginRemovesTheExpiredTokensOfTheUser() {
        User user = persistUser();
        String staleToken = authService.createAndSaveRefreshToken(user, false);
        RefreshToken staleRow = findStoredToken(staleToken);
        staleRow.setExpiresAt(Instant.now().minusSeconds(EXPIRED_SECONDS_AGO));
        refreshTokenRepository.save(staleRow);

        authService.createAndSaveRefreshToken(user, false);

        assertThat(refreshTokenRepository.findByToken(TokenHasher.hash(staleToken))).isEmpty();
        assertThat(refreshTokenRepository.findByUserOrderByCreatedAtAscIdAsc(user)).hasSize(1);
    }

    @Test
    void concurrentLoginsAtTheCapDoNotFailWithOptimisticLocking() throws Exception {
        User user = persistUser();
        for (int device = 0; device < MAX_REFRESH_TOKENS_PER_USER; device++) {
            authService.createAndSaveRefreshToken(user, false);
        }

        CountDownLatch startSignal = new CountDownLatch(1);
        ExecutorService executor = Executors.newFixedThreadPool(CONCURRENT_REFRESH_COUNT);
        try {
            List<Future<String>> createdTokens = new ArrayList<>();
            for (int attempt = 0; attempt < CONCURRENT_REFRESH_COUNT; attempt++) {
                Callable<String> loginCall = () -> {
                    startSignal.await();
                    return authService.createAndSaveRefreshToken(user, false);
                };
                createdTokens.add(executor.submit(loginCall));
            }
            startSignal.countDown();

            for (Future<String> createdToken : createdTokens) {
                String rawToken = createdToken.get(CONCURRENT_REFRESH_TIMEOUT_SECONDS, TimeUnit.SECONDS);
                assertThat(rawToken).isNotBlank();
            }
        } finally {
            executor.shutdownNow();
        }
    }

    private RefreshToken findStoredToken(String rawToken) {
        return refreshTokenRepository.findByToken(TokenHasher.hash(rawToken)).orElseThrow();
    }

    private User persistUser() {
        String username = "device-user-" + USER_SEQUENCE.incrementAndGet();
        User user = new User();
        user.setUsername(username);
        user.setEmail(username + "@example.com");
        user.setPassword("encoded-password");
        user.setRole(Role.USER);
        user.setAuthProvider(AuthProvider.LOCAL);
        user.setEmailVerified(true);
        return userRepository.save(user);
    }
}
