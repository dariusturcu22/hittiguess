package org.dariusturcu.backend.service;

import org.dariusturcu.backend.analytics.AnalyticsEventType;
import org.dariusturcu.backend.analytics.UsageEvent;
import org.dariusturcu.backend.analytics.SignInFailed;
import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.exception.EmailNotVerifiedException;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.model.EmailVerificationToken;
import org.dariusturcu.backend.model.PasswordResetToken;
import org.dariusturcu.backend.model.RefreshToken;
import org.dariusturcu.backend.model.auth.AuthResult;
import org.dariusturcu.backend.model.auth.LoginOutcome;
import org.dariusturcu.backend.model.auth.LoginRequest;
import org.dariusturcu.backend.model.auth.RegisterRequest;
import org.dariusturcu.backend.model.auth.RegisterResult;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.EmailVerificationTokenRepository;
import org.dariusturcu.backend.repository.PasswordResetTokenRepository;
import org.dariusturcu.backend.repository.RefreshTokenRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.util.JwtUtil;
import org.dariusturcu.backend.security.util.TokenHasher;
import org.dariusturcu.backend.websocket.UserAccessRevokedEvent;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    private static final long TOKEN_EXPIRATION_MILLIS = 3_600_000L;
    private static final int MAX_REFRESH_TOKENS_PER_USER = 3;
    private static final long REFRESH_REUSE_GRACE_SECONDS = 10L;
    private static final long SECONDS_BETWEEN_LOGINS = 60L;
    private static final String CLIENT_ADDRESS = "192.0.2.10";

    @Mock
    private UserRepository userRepository;
    @Mock
    private RefreshTokenRepository refreshTokenRepository;
    @Mock
    private EmailVerificationTokenRepository emailVerificationTokenRepository;
    @Mock
    private PasswordResetTokenRepository passwordResetTokenRepository;
    @Mock
    private JwtUtil jwtUtil;
    @Mock
    private AuthenticationManager authenticationManager;
    @Mock
    private EmailService emailService;
    @Mock
    private TwoFactorService twoFactorService;
    @Mock
    private LoginAttemptService loginAttemptService;
    @Mock
    private ApplicationEventPublisher eventPublisher;

    private final PasswordEncoder passwordEncoder = new BCryptPasswordEncoder(4);

    private AuthService authService;

    @BeforeEach
    void setUp() {
        authService = new AuthService(userRepository, refreshTokenRepository, emailVerificationTokenRepository,
                passwordResetTokenRepository, passwordEncoder, jwtUtil, authenticationManager,
                emailService, twoFactorService, loginAttemptService, eventPublisher);
        ReflectionTestUtils.setField(authService, "emailVerificationTokenExpirationMillis", TOKEN_EXPIRATION_MILLIS);
        ReflectionTestUtils.setField(authService, "passwordResetTokenExpirationMillis", TOKEN_EXPIRATION_MILLIS);
        ReflectionTestUtils.setField(authService, "frontendUrl", "http://localhost:3000");
        ReflectionTestUtils.setField(authService, "maxRefreshTokensPerUser", MAX_REFRESH_TOKENS_PER_USER);
        ReflectionTestUtils.setField(authService, "refreshReuseGraceSeconds", REFRESH_REUSE_GRACE_SECONDS);
    }

    private User buildUser(boolean emailVerified, boolean twoFactorEnabled) {
        User user = new User();
        user.setId(1L);
        user.setUsername("player");
        user.setEmail("player@example.com");
        user.setPassword(passwordEncoder.encode("password123"));
        user.setRole(Role.USER);
        user.setEmailVerified(emailVerified);
        user.setTwoFactorEnabled(twoFactorEnabled);
        return user;
    }

    private RefreshToken buildSessionToken() {
        RefreshToken sessionToken = new RefreshToken();
        sessionToken.setExpiresAt(Instant.now().plusSeconds(3_600L));
        return sessionToken;
    }

    private RefreshToken buildSessionToken(long id) {
        RefreshToken sessionToken = buildSessionToken();
        sessionToken.setId(id);
        return sessionToken;
    }

    @Test
    void registerSendsAVerificationEmailAndDoesNotIssueTokens() {
        RegisterRequest request = new RegisterRequest("player", "player@example.com", "password123", true);
        when(userRepository.existsUserByUsername("player")).thenReturn(false);
        when(userRepository.existsUserByEmail("player@example.com")).thenReturn(false);
        org.mockito.ArgumentCaptor<User> savedCaptor = org.mockito.ArgumentCaptor.forClass(User.class);
        when(userRepository.save(savedCaptor.capture())).thenAnswer(invocation -> {
            User user = invocation.getArgument(0);
            user.setId(1L);
            return user;
        });

        RegisterResult result = authService.register(request);

        assertThat(result.id()).isEqualTo(1L);
        assertThat(savedCaptor.getValue().getAcceptedTermsVersion())
                .isEqualTo(org.dariusturcu.backend.model.user.TermsVersion.CURRENT);
        assertThat(savedCaptor.getValue().getAcceptedTermsAt()).isNotNull();
        verify(emailService).sendVerificationEmail(eq("player@example.com"), anyString());
        verify(jwtUtil, never()).generateToken(any(User.class));
    }

    @Test
    void registerStoresAndChecksTheEmailInLowerCase() {
        RegisterRequest request = new RegisterRequest("player", "  Player@Example.COM ", "password123", true);
        when(userRepository.existsUserByUsername("player")).thenReturn(false);
        when(userRepository.existsUserByEmail("player@example.com")).thenReturn(false);
        when(userRepository.save(any(User.class))).thenAnswer(invocation -> invocation.getArgument(0));

        RegisterResult result = authService.register(request);

        assertThat(result.email()).isEqualTo("player@example.com");
    }

    @Test
    void loginLooksTheAccountUpByTheLowerCasedEmail() {
        User user = buildUser(true, false);
        when(userRepository.findUserByEmail("player@example.com")).thenReturn(Optional.of(user));
        when(jwtUtil.generateToken(user)).thenReturn("access-token");
        when(jwtUtil.generateRefreshToken()).thenReturn("refresh-token");
        when(jwtUtil.getRefreshExpirationSeconds()).thenReturn(604800L);

        authService.login(new LoginRequest("Player@Example.com", "password123", false), CLIENT_ADDRESS);

        verify(authenticationManager).authenticate(
                new org.springframework.security.authentication.UsernamePasswordAuthenticationToken(
                        "player@example.com", "password123"));
    }

    @Test
    void verifyEmailForAPendingChangeSwapsTheAddressAndEndsEverySession() {
        User user = buildUser(true, false);
        EmailVerificationToken token = new EmailVerificationToken();
        token.setUser(user);
        token.setToken(TokenHasher.hash("raw-token"));
        token.setPendingEmail("new@example.com");
        token.setExpiresAt(Instant.now().plusSeconds(60));
        when(emailVerificationTokenRepository.findByToken(TokenHasher.hash("raw-token")))
                .thenReturn(Optional.of(token));
        when(userRepository.existsUserByEmail("new@example.com")).thenReturn(false);

        authService.verifyEmail("raw-token");

        assertThat(user.getEmail()).isEqualTo("new@example.com");
        assertThat(user.isEmailVerified()).isTrue();
        verify(refreshTokenRepository).deleteRefreshTokenByUser(user);
        verify(emailVerificationTokenRepository).delete(token);
    }

    @Test
    void verifyEmailForAPendingChangeToAnAddressTakenInTheMeantimeIsRejected() {
        User user = buildUser(true, false);
        EmailVerificationToken token = new EmailVerificationToken();
        token.setUser(user);
        token.setToken(TokenHasher.hash("raw-token"));
        token.setPendingEmail("taken@example.com");
        token.setExpiresAt(Instant.now().plusSeconds(60));
        when(emailVerificationTokenRepository.findByToken(TokenHasher.hash("raw-token")))
                .thenReturn(Optional.of(token));
        when(userRepository.existsUserByEmail("taken@example.com")).thenReturn(true);

        assertThatThrownBy(() -> authService.verifyEmail("raw-token")).isInstanceOf(ConflictException.class);

        assertThat(user.getEmail()).isEqualTo("player@example.com");
        verify(emailVerificationTokenRepository).delete(token);
    }

    @Test
    void registerRejectsAnAlreadyTakenUsernameOrEmail() {
        RegisterRequest request = new RegisterRequest("player", "player@example.com", "password123", true);
        when(userRepository.existsUserByUsername("player")).thenReturn(true);

        assertThatThrownBy(() -> authService.register(request)).isInstanceOf(ConflictException.class);
        verify(userRepository, never()).save(any());
    }

    @Test
    void loginBlocksAnUnverifiedAccountWithADistinctError() {
        User user = buildUser(false, false);
        when(userRepository.findUserByEmail("player@example.com")).thenReturn(Optional.of(user));

        assertThatThrownBy(() -> authService.login(new LoginRequest("player@example.com", "password123", false), CLIENT_ADDRESS))
                .isInstanceOf(EmailNotVerifiedException.class);

        verify(jwtUtil, never()).generateToken(any(User.class));
    }

    @Test
    void loginCompletesNormallyForAVerifiedAccountWithoutTwoFactor() {
        User user = buildUser(true, false);
        when(userRepository.findUserByEmail("player@example.com")).thenReturn(Optional.of(user));
        when(jwtUtil.generateToken(user)).thenReturn("access-token");
        when(jwtUtil.generateRefreshToken()).thenReturn("refresh-token");
        when(jwtUtil.getRefreshExpirationSeconds()).thenReturn(604800L);

        LoginOutcome outcome = authService.login(new LoginRequest("player@example.com", "password123", false), CLIENT_ADDRESS);

        assertThat(outcome).isInstanceOf(LoginOutcome.Completed.class);
        AuthResult result = ((LoginOutcome.Completed) outcome).authResult();
        assertThat(result.accessToken()).isEqualTo("access-token");
        verify(refreshTokenRepository).save(any(RefreshToken.class));
    }

    @Test
    void loginWithRememberMePersistsALongLivedFlaggedToken() {
        User user = buildUser(true, false);
        when(userRepository.findUserByEmail("player@example.com")).thenReturn(Optional.of(user));
        when(jwtUtil.generateToken(user)).thenReturn("access-token");
        when(jwtUtil.generateRefreshToken()).thenReturn("refresh-token");
        when(jwtUtil.getRememberedRefreshExpirationSeconds()).thenReturn(2_592_000L);

        LoginOutcome outcome = authService.login(new LoginRequest("player@example.com", "password123", true), CLIENT_ADDRESS);
        verify(eventPublisher).publishEvent(UsageEvent.of(AnalyticsEventType.LOGIN));

        assertThat(outcome).isInstanceOf(LoginOutcome.Completed.class);
        AuthResult result = ((LoginOutcome.Completed) outcome).authResult();
        assertThat(result.rememberMe()).isTrue();
        ArgumentCaptor<RefreshToken> savedTokenCaptor = ArgumentCaptor.forClass(RefreshToken.class);
        verify(refreshTokenRepository).save(savedTokenCaptor.capture());
        RefreshToken savedToken = savedTokenCaptor.getValue();
        assertThat(savedToken.isRememberMe()).isTrue();
        assertThat(savedToken.getExpiresAt())
                .isAfter(Instant.now().plusSeconds(2_591_000L));
    }

    @Test
    void loginWithoutRememberMePersistsAStandardUnflaggedToken() {
        User user = buildUser(true, false);
        when(userRepository.findUserByEmail("player@example.com")).thenReturn(Optional.of(user));
        when(jwtUtil.generateToken(user)).thenReturn("access-token");
        when(jwtUtil.generateRefreshToken()).thenReturn("refresh-token");
        when(jwtUtil.getRefreshExpirationSeconds()).thenReturn(604_800L);

        LoginOutcome outcome = authService.login(new LoginRequest("player@example.com", "password123", false), CLIENT_ADDRESS);

        assertThat(outcome).isInstanceOf(LoginOutcome.Completed.class);
        AuthResult result = ((LoginOutcome.Completed) outcome).authResult();
        assertThat(result.rememberMe()).isFalse();
        ArgumentCaptor<RefreshToken> savedTokenCaptor = ArgumentCaptor.forClass(RefreshToken.class);
        verify(refreshTokenRepository).save(savedTokenCaptor.capture());
        RefreshToken savedToken = savedTokenCaptor.getValue();
        assertThat(savedToken.isRememberMe()).isFalse();
        assertThat(savedToken.getExpiresAt())
                .isBefore(Instant.now().plusSeconds(604_801L));
    }

    @Test
    void refreshRotationPreservesTheRememberMeFlag() {
        User user = buildUser(true, false);
        RefreshToken storedToken = new RefreshToken();
        storedToken.setToken(TokenHasher.hash("old-refresh-token"));
        storedToken.setUser(user);
        storedToken.setRememberMe(true);
        storedToken.setExpiresAt(Instant.now().plusSeconds(1_000L));
        when(refreshTokenRepository.findByToken(TokenHasher.hash("old-refresh-token")))
                .thenReturn(Optional.of(storedToken));
        when(jwtUtil.generateToken(user)).thenReturn("access-token");
        when(jwtUtil.generateRefreshToken()).thenReturn("refresh-token");
        when(jwtUtil.getRememberedRefreshExpirationSeconds()).thenReturn(2_592_000L);

        AuthResult result = authService.refreshTokens("old-refresh-token");

        assertThat(result.rememberMe()).isTrue();
        ArgumentCaptor<RefreshToken> savedTokenCaptor = ArgumentCaptor.forClass(RefreshToken.class);
        verify(refreshTokenRepository).save(savedTokenCaptor.capture());
        assertThat(savedTokenCaptor.getValue().isRememberMe()).isTrue();
    }

    @Test
    void loginForATwoFactorEnabledAccountReturnsAPendingTokenInsteadOfCompletingLogin() {
        User user = buildUser(true, true);
        when(userRepository.findUserByEmail("player@example.com")).thenReturn(Optional.of(user));
        when(jwtUtil.generateTwoFactorPendingToken(user)).thenReturn("pending-token");

        LoginOutcome outcome = authService.login(new LoginRequest("player@example.com", "password123", false), CLIENT_ADDRESS);

        assertThat(outcome).isInstanceOf(LoginOutcome.TwoFactorRequired.class);
        assertThat(((LoginOutcome.TwoFactorRequired) outcome).pendingToken()).isEqualTo("pending-token");
        verify(refreshTokenRepository, never()).save(any());
    }

    @Test
    void verifyTwoFactorRejectsAWrongCode() {
        User user = buildUser(true, true);
        when(jwtUtil.isTwoFactorPendingToken("pending-token")).thenReturn(true);
        when(jwtUtil.extractUserId("pending-token")).thenReturn(1L);
        when(userRepository.findById(1L)).thenReturn(Optional.of(user));
        when(twoFactorService.verifyLoginCode(user, "000000")).thenReturn(false);

        assertThatThrownBy(() -> authService.verifyTwoFactor("pending-token", "000000"))
                .isInstanceOf(BadCredentialsException.class);
    }

    @Test
    void verifyTwoFactorIssuesRealTokensOnACorrectCode() {
        User user = buildUser(true, true);
        when(jwtUtil.isTwoFactorPendingToken("pending-token")).thenReturn(true);
        when(jwtUtil.extractUserId("pending-token")).thenReturn(1L);
        when(userRepository.findById(1L)).thenReturn(Optional.of(user));
        when(twoFactorService.verifyLoginCode(user, "123456")).thenReturn(true);
        when(jwtUtil.generateToken(user)).thenReturn("access-token");
        when(jwtUtil.generateRefreshToken()).thenReturn("refresh-token");
        when(jwtUtil.getRefreshExpirationSeconds()).thenReturn(604800L);

        AuthResult result = authService.verifyTwoFactor("pending-token", "123456");

        assertThat(result.accessToken()).isEqualTo("access-token");
        verify(loginAttemptService).resetFailures(user);
    }

    @Test
    void loginForALockedAccountIsRefusedBeforeThePasswordIsChecked() {
        User user = buildUser(true, false);
        when(userRepository.findUserByEmail("player@example.com")).thenReturn(Optional.of(user));
        doThrow(new BadCredentialsException("Invalid username or password")).when(loginAttemptService).requireNotLocked(user);

        assertThatThrownBy(() -> authService.login(new LoginRequest("player@example.com", "password123", false), CLIENT_ADDRESS))
                .isInstanceOf(BadCredentialsException.class)
                .hasMessage("Invalid username or password");

        verify(authenticationManager, never()).authenticate(any());
    }

    @Test
    void loginWithAWrongPasswordRecordsAFailedAttempt() {
        User user = buildUser(true, false);
        when(userRepository.findUserByEmail("player@example.com")).thenReturn(Optional.of(user));
        when(authenticationManager.authenticate(any())).thenThrow(new BadCredentialsException("Bad credentials"));

        assertThatThrownBy(() -> authService.login(new LoginRequest("player@example.com", "wrong-password", false), CLIENT_ADDRESS))
                .isInstanceOf(BadCredentialsException.class);
        verify(eventPublisher).publishEvent(new SignInFailed());
        verify(eventPublisher, never()).publishEvent(UsageEvent.of(AnalyticsEventType.LOGIN));

        verify(loginAttemptService).recordPasswordFailure(1L, CLIENT_ADDRESS);
        verify(loginAttemptService, never()).recordFailure(any());
        verify(loginAttemptService, never()).resetFailures(any());
    }

    @Test
    void aCompletedLoginResetsTheFailedAttempts() {
        User user = buildUser(true, false);
        when(userRepository.findUserByEmail("player@example.com")).thenReturn(Optional.of(user));
        when(jwtUtil.generateToken(user)).thenReturn("access-token");
        when(jwtUtil.generateRefreshToken()).thenReturn("refresh-token");
        when(jwtUtil.getRefreshExpirationSeconds()).thenReturn(604800L);

        authService.login(new LoginRequest("player@example.com", "password123", false), CLIENT_ADDRESS);

        verify(loginAttemptService).resetFailures(user);
    }

    @Test
    void aCorrectPasswordOnATwoFactorAccountDoesNotResetTheFailedAttempts() {
        User user = buildUser(true, true);
        when(userRepository.findUserByEmail("player@example.com")).thenReturn(Optional.of(user));
        when(jwtUtil.generateTwoFactorPendingToken(user)).thenReturn("pending-token");

        authService.login(new LoginRequest("player@example.com", "password123", false), CLIENT_ADDRESS);

        verify(loginAttemptService, never()).resetFailures(any());
    }

    @Test
    void aWrongTwoFactorCodeRecordsAFailedAttempt() {
        User user = buildUser(true, true);
        when(jwtUtil.isTwoFactorPendingToken("pending-token")).thenReturn(true);
        when(jwtUtil.extractUserId("pending-token")).thenReturn(1L);
        when(userRepository.findById(1L)).thenReturn(Optional.of(user));
        when(twoFactorService.verifyLoginCode(user, "000000")).thenReturn(false);

        assertThatThrownBy(() -> authService.verifyTwoFactor("pending-token", "000000"))
                .isInstanceOf(BadCredentialsException.class);

        verify(loginAttemptService).recordFailure(1L);
    }

    @Test
    void verifyTwoFactorForALockedAccountIsRefusedBeforeTheCodeIsChecked() {
        User user = buildUser(true, true);
        when(jwtUtil.isTwoFactorPendingToken("pending-token")).thenReturn(true);
        when(jwtUtil.extractUserId("pending-token")).thenReturn(1L);
        when(userRepository.findById(1L)).thenReturn(Optional.of(user));
        doThrow(new BadCredentialsException("Invalid username or password")).when(loginAttemptService).requireNotLocked(user);

        assertThatThrownBy(() -> authService.verifyTwoFactor("pending-token", "123456"))
                .isInstanceOf(BadCredentialsException.class)
                .hasMessage("Invalid username or password");

        verify(twoFactorService, never()).verifyLoginCode(any(), anyString());
    }

    @Test
    void verifyEmailWithAValidTokenMarksTheAccountVerifiedAndConsumesTheToken() {
        User user = buildUser(false, false);
        EmailVerificationToken token = new EmailVerificationToken();
        token.setUser(user);
        token.setToken(TokenHasher.hash("raw-token"));
        token.setExpiresAt(Instant.now().plusSeconds(60));
        when(emailVerificationTokenRepository.findByToken(TokenHasher.hash("raw-token")))
                .thenReturn(Optional.of(token));

        authService.verifyEmail("raw-token");

        assertThat(user.isEmailVerified()).isTrue();
        verify(emailVerificationTokenRepository).delete(token);
    }

    @Test
    void verifyEmailWithAnExpiredTokenIsRejectedAndTheTokenIsConsumed() {
        User user = buildUser(false, false);
        EmailVerificationToken token = new EmailVerificationToken();
        token.setUser(user);
        token.setToken(TokenHasher.hash("raw-token"));
        token.setExpiresAt(Instant.now().minusSeconds(60));
        when(emailVerificationTokenRepository.findByToken(TokenHasher.hash("raw-token")))
                .thenReturn(Optional.of(token));

        assertThatThrownBy(() -> authService.verifyEmail("raw-token"))
                .isInstanceOf(ResourceNotFoundException.class);

        assertThat(user.isEmailVerified()).isFalse();
        verify(emailVerificationTokenRepository).delete(token);
    }

    @Test
    void verifyEmailWithAnUnknownTokenIsRejected() {
        when(emailVerificationTokenRepository.findByToken(anyString())).thenReturn(Optional.empty());

        assertThatThrownBy(() -> authService.verifyEmail("unknown-token"))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void resendVerificationEmailDoesNothingForAnAlreadyVerifiedAccount() {
        User user = buildUser(true, false);
        when(userRepository.findUserByEmail("player@example.com")).thenReturn(Optional.of(user));

        authService.resendVerificationEmail("player@example.com");

        verify(emailService, never()).sendVerificationEmail(anyString(), anyString());
    }

    @Test
    void resendVerificationEmailDoesNothingForANonexistentAccount() {
        when(userRepository.findUserByEmail("nobody@example.com")).thenReturn(Optional.empty());

        authService.resendVerificationEmail("nobody@example.com");

        verify(emailService, never()).sendVerificationEmail(anyString(), anyString());
    }

    @Test
    void requestPasswordResetAlwaysReturnsNormallyForANonexistentEmail() {
        when(userRepository.findUserByEmail("nobody@example.com")).thenReturn(Optional.empty());

        authService.requestPasswordReset("nobody@example.com");

        verify(emailService, never()).sendPasswordResetEmail(anyString(), anyString());
    }

    @Test
    void requestPasswordResetSendsAnEmailForARealAccount() {
        User user = buildUser(true, false);
        when(userRepository.findUserByEmail("player@example.com")).thenReturn(Optional.of(user));

        authService.requestPasswordReset("player@example.com");

        verify(emailService).sendPasswordResetEmail(eq("player@example.com"), anyString());
    }

    @Test
    void confirmPasswordResetWithAValidTokenChangesThePasswordAndRevokesSessions() {
        User user = buildUser(true, false);
        String originalHash = user.getPassword();
        PasswordResetToken token = new PasswordResetToken();
        token.setUser(user);
        token.setToken(TokenHasher.hash("raw-token"));
        token.setExpiresAt(Instant.now().plusSeconds(60));
        when(passwordResetTokenRepository.findByToken(TokenHasher.hash("raw-token")))
                .thenReturn(Optional.of(token));

        authService.confirmPasswordReset("raw-token", "new-password123");

        assertThat(user.getPassword()).isNotEqualTo(originalHash);
        assertThat(token.isUsed()).isTrue();
        verify(refreshTokenRepository).deleteRefreshTokenByUser(user);
    }

    @Test
    void confirmPasswordResetRejectsAnAlreadyUsedToken() {
        User user = buildUser(true, false);
        PasswordResetToken token = new PasswordResetToken();
        token.setUser(user);
        token.setToken(TokenHasher.hash("raw-token"));
        token.setExpiresAt(Instant.now().plusSeconds(60));
        token.setUsed(true);
        when(passwordResetTokenRepository.findByToken(TokenHasher.hash("raw-token")))
                .thenReturn(Optional.of(token));

        assertThatThrownBy(() -> authService.confirmPasswordReset("raw-token", "new-password123"))
                .isInstanceOf(ConflictException.class);
    }

    @Test
    void confirmPasswordResetRejectsAnExpiredToken() {
        User user = buildUser(true, false);
        PasswordResetToken token = new PasswordResetToken();
        token.setUser(user);
        token.setToken(TokenHasher.hash("raw-token"));
        token.setExpiresAt(Instant.now().minusSeconds(60));
        when(passwordResetTokenRepository.findByToken(TokenHasher.hash("raw-token")))
                .thenReturn(Optional.of(token));

        assertThatThrownBy(() -> authService.confirmPasswordReset("raw-token", "new-password123"))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void refreshIssuesANewTokenAndKeepsTheUsedOneUntilTheNewOneIsUsed() {
        User user = buildUser(true, false);
        RefreshToken storedToken = new RefreshToken();
        storedToken.setToken(TokenHasher.hash("old-refresh-token"));
        storedToken.setUser(user);
        Instant usedTokenExpiry = Instant.now().plusSeconds(3_600L);
        storedToken.setExpiresAt(usedTokenExpiry);
        storedToken.setRememberMe(true);
        when(refreshTokenRepository.findByToken(TokenHasher.hash("old-refresh-token")))
                .thenReturn(Optional.of(storedToken));
        when(jwtUtil.generateToken(user)).thenReturn("new-access-token");
        when(jwtUtil.generateRefreshToken()).thenReturn("new-refresh-token");

        AuthResult result = authService.refreshTokens("old-refresh-token");

        assertThat(result.accessToken()).isEqualTo("new-access-token");
        assertThat(result.rememberMe()).isTrue();
        assertThat(storedToken.getExpiresAt()).isEqualTo(usedTokenExpiry);
        verify(refreshTokenRepository, never()).delete(storedToken);
        verify(refreshTokenRepository, never()).deleteRefreshTokenByUser(any(User.class));
    }

    @Test
    void refreshNeverExtendsATokenThatExpiresSoonerThanTheGraceWindow() {
        User user = buildUser(true, false);
        Instant soonerExpiry = Instant.now().plusSeconds(2L);
        RefreshToken storedToken = new RefreshToken();
        storedToken.setToken(TokenHasher.hash("old-refresh-token"));
        storedToken.setUser(user);
        storedToken.setExpiresAt(soonerExpiry);
        when(refreshTokenRepository.findByToken(TokenHasher.hash("old-refresh-token")))
                .thenReturn(Optional.of(storedToken));
        when(jwtUtil.generateToken(user)).thenReturn("new-access-token");
        when(jwtUtil.generateRefreshToken()).thenReturn("new-refresh-token");

        authService.refreshTokens("old-refresh-token");

        assertThat(storedToken.getExpiresAt()).isEqualTo(soonerExpiry);
    }

    @Test
    void creatingATokenKeepsTheOtherDeviceTokensOfTheUser() {
        User user = buildUser(true, false);
        when(refreshTokenRepository.findByUserOrderByCreatedAtAscIdAsc(user)).thenReturn(List.of(buildSessionToken()));
        when(jwtUtil.generateRefreshToken()).thenReturn("refresh-token");
        when(jwtUtil.getRefreshExpirationSeconds()).thenReturn(604_800L);

        authService.createAndSaveRefreshToken(user, false);

        verify(refreshTokenRepository, never()).deleteRefreshTokenByUser(any(User.class));
        verify(refreshTokenRepository, never()).deleteByDeviceId(any());
        verify(refreshTokenRepository).deleteByUserAndExpiresAtBefore(eq(user), any(Instant.class));
        verify(refreshTokenRepository).save(any(RefreshToken.class));
    }

    @Test
    void creatingATokenAtTheCapRemovesTheOldestTokensFirst() {
        User user = buildUser(true, false);
        long oldestTokenId = 1L;
        long middleTokenId = 2L;
        long newestTokenId = 3L;
        RefreshToken oldestToken = buildSessionToken(oldestTokenId);
        RefreshToken middleToken = buildSessionToken(middleTokenId);
        RefreshToken newestToken = buildSessionToken(newestTokenId);
        Instant firstLogin = Instant.now().minusSeconds(SECONDS_BETWEEN_LOGINS * 3);
        oldestToken.setCreatedAt(firstLogin);
        middleToken.setCreatedAt(firstLogin.plusSeconds(SECONDS_BETWEEN_LOGINS));
        newestToken.setCreatedAt(firstLogin.plusSeconds(SECONDS_BETWEEN_LOGINS * 2));
        when(refreshTokenRepository.findByUserOrderByCreatedAtAscIdAsc(user))
                .thenReturn(List.of(oldestToken, middleToken, newestToken));
        when(jwtUtil.generateRefreshToken()).thenReturn("refresh-token");
        when(jwtUtil.getRefreshExpirationSeconds()).thenReturn(604_800L);

        authService.createAndSaveRefreshToken(user, false);

        verify(refreshTokenRepository).deleteByDeviceId(oldestToken.getDeviceId());
    }

    @Test
    void refreshRejectsAnExpiredTokenAndDeletesIt() {
        User user = buildUser(true, false);
        RefreshToken expiredToken = new RefreshToken();
        expiredToken.setToken(TokenHasher.hash("expired-refresh-token"));
        expiredToken.setUser(user);
        expiredToken.setExpiresAt(Instant.now().minusSeconds(60L));
        when(refreshTokenRepository.findByToken(TokenHasher.hash("expired-refresh-token")))
                .thenReturn(Optional.of(expiredToken));

        assertThatThrownBy(() -> authService.refreshTokens("expired-refresh-token"))
                .isInstanceOf(RuntimeException.class)
                .hasMessageContaining("expired");
        verify(refreshTokenRepository).delete(expiredToken);
        verify(jwtUtil, never()).generateToken(any(User.class));
    }

    @Test
    void loginFromALockedAddressIsRefusedBeforeThePasswordIsChecked() {
        User user = buildUser(true, false);
        when(userRepository.findUserByEmail("player@example.com")).thenReturn(Optional.of(user));
        doThrow(new BadCredentialsException("Invalid username or password"))
                .when(loginAttemptService).requirePasswordNotLocked(1L, CLIENT_ADDRESS);

        assertThatThrownBy(() -> authService.login(new LoginRequest("player@example.com", "password123", false), CLIENT_ADDRESS))
                .isInstanceOf(BadCredentialsException.class);

        verify(authenticationManager, never()).authenticate(any());
    }

    @Test
    void aPasswordResetEndsIssuedAccessTokensAndOpenSockets() {
        User user = buildUser(true, false);
        PasswordResetToken token = new PasswordResetToken();
        token.setUser(user);
        token.setToken(TokenHasher.hash("raw-token"));
        token.setExpiresAt(Instant.now().plusSeconds(60));
        when(passwordResetTokenRepository.findByToken(TokenHasher.hash("raw-token"))).thenReturn(Optional.of(token));

        authService.confirmPasswordReset("raw-token", "new-password123");

        verify(userRepository).incrementTokenVersion(1L);
        verify(eventPublisher).publishEvent(new UserAccessRevokedEvent(1L));
    }

    @Test
    void anEmailChangeEndsIssuedAccessTokensAndOpenSockets() {
        User user = buildUser(true, false);
        EmailVerificationToken token = new EmailVerificationToken();
        token.setUser(user);
        token.setToken(TokenHasher.hash("raw-token"));
        token.setPendingEmail("new@example.com");
        token.setExpiresAt(Instant.now().plusSeconds(60));
        when(emailVerificationTokenRepository.findByToken(TokenHasher.hash("raw-token"))).thenReturn(Optional.of(token));

        authService.verifyEmail("raw-token");

        verify(userRepository).incrementTokenVersion(1L);
        verify(eventPublisher).publishEvent(new UserAccessRevokedEvent(1L));
    }

    @Test
    void aLogoutEndsIssuedAccessTokensAndOpenSockets() {
        RefreshToken storedToken = buildSessionToken();
        storedToken.setUser(buildUser(true, false));
        when(refreshTokenRepository.findByToken(TokenHasher.hash("device-token"))).thenReturn(Optional.of(storedToken));

        authService.revokeRefreshToken("device-token");

        verify(refreshTokenRepository).deleteByDeviceId(storedToken.getDeviceId());
        verify(userRepository).incrementTokenVersion(1L);
        verify(eventPublisher).publishEvent(new UserAccessRevokedEvent(1L));
    }

    @Test
    void aSecondFactorStepStartedBeforeSessionsEndedIsRefused() {
        User user = buildUser(true, true);
        user.setTokenVersion(1);
        when(jwtUtil.isTwoFactorPendingToken("pending-token")).thenReturn(true);
        when(jwtUtil.extractUserId("pending-token")).thenReturn(1L);
        when(userRepository.findById(1L)).thenReturn(Optional.of(user));

        assertThatThrownBy(() -> authService.verifyTwoFactor("pending-token", "123456"))
                .isInstanceOf(BadCredentialsException.class);

        verify(twoFactorService, never()).verifyLoginCode(any(), anyString());
    }
}
