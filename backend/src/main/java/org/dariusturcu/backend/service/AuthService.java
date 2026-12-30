package org.dariusturcu.backend.service;

import io.jsonwebtoken.JwtException;
import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.analytics.AnalyticsEventType;
import org.dariusturcu.backend.analytics.SignInFailed;
import org.dariusturcu.backend.analytics.UsageEvent;
import org.dariusturcu.backend.exception.AccountSuspendedException;
import org.dariusturcu.backend.exception.ConflictException;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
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
import org.dariusturcu.backend.model.user.AuthProvider;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.EmailVerificationTokenRepository;
import org.dariusturcu.backend.repository.PasswordResetTokenRepository;
import org.dariusturcu.backend.repository.RefreshTokenRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.util.JwtUtil;
import org.dariusturcu.backend.security.util.TokenHasher;
import org.dariusturcu.backend.util.EmailAddresses;
import org.dariusturcu.backend.websocket.UserAccessRevokedEvent;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Transactional
public class AuthService {
    private static final String EMAIL_NOT_VERIFIED_MESSAGE =
            "Email not verified, check your inbox for a verification link";

    private static final int MAX_UNUSED_RENEWALS_PER_DEVICE = 5;

    private final UserRepository userRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final EmailVerificationTokenRepository emailVerificationTokenRepository;
    private final PasswordResetTokenRepository passwordResetTokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtUtil jwtUtil;
    private final AuthenticationManager authenticationManager;
    private final EmailService emailService;
    private final TwoFactorService twoFactorService;
    private final LoginAttemptService loginAttemptService;
    private final ApplicationEventPublisher eventPublisher;

    @Value("${email.verification-token-expiration}")
    private long emailVerificationTokenExpirationMillis;

    @Value("${email.password-reset-token-expiration}")
    private long passwordResetTokenExpirationMillis;

    @Value("${frontend.url}")
    private String frontendUrl;

    @Value("${jwt.max-refresh-tokens-per-user}")
    private int maxRefreshTokensPerUser;

    @Value("${jwt.refresh-reuse-grace-seconds}")
    private long refreshReuseGraceSeconds;

    public RegisterResult register(RegisterRequest request) {
        String email = EmailAddresses.normalize(request.email());
        boolean usernameOrEmailTaken = userRepository.existsUserByUsername(request.username())
                || userRepository.existsUserByEmail(email);

        if (usernameOrEmailTaken) {
            throw new ConflictException("Username or email already in use");
        }

        User user = new User();
        user.setUsername(request.username());
        user.setEmail(email);
        user.setPassword(passwordEncoder.encode(request.password()));
        user.setAuthProvider(AuthProvider.LOCAL);
        user.setRole(Role.USER);
        user.setEmailVerified(false);
        user.setAcceptedTermsVersion(org.dariusturcu.backend.model.user.TermsVersion.CURRENT);
        user.setAcceptedTermsAt(Instant.now());

        User savedUser = userRepository.save(user);
        sendVerificationEmail(savedUser);

        return new RegisterResult(savedUser.getId(), savedUser.getUsername(), savedUser.getEmail());
    }

    public LoginOutcome login(LoginRequest request, String clientAddress) {
        User user = authenticatePassword(request.email(), request.password(), clientAddress);

        // Checked after the password, so only the account holder learns of a suspension.
        requireNotSuspended(user);

        if (!user.isEmailVerified()) {
            throw new EmailNotVerifiedException(EMAIL_NOT_VERIFIED_MESSAGE);
        }

        loginAttemptService.resetPasswordFailures(user.getId(), clientAddress);

        if (user.isTwoFactorEnabled()) {
            return new LoginOutcome.TwoFactorRequired(jwtUtil.generateTwoFactorPendingToken(user));
        }

        loginAttemptService.resetFailures(user);
        return new LoginOutcome.Completed(issueTokens(user, Boolean.TRUE.equals(request.rememberMe())));
    }

    // Proves the password under the sign-in lockout. It grants nothing by itself: each caller
    // still applies its own account checks.
    public User authenticatePassword(String rawEmail, String password, String clientAddress) {
        String email = EmailAddresses.normalize(rawEmail);
        // Reject locked sign-ins before checking password so valid guesses during lockout cannot succeed.
        userRepository.findUserByEmail(email).ifPresent(existingUser -> {
            loginAttemptService.requireNotLocked(existingUser);
            loginAttemptService.requirePasswordNotLocked(existingUser.getId(), clientAddress);
        });

        try {
            authenticationManager.authenticate(new UsernamePasswordAuthenticationToken(email, password));
        } catch (IllegalArgumentException passwordlessAccountException) {
            // BCrypt throws this for passwordless OAuth accounts; return generic credentials error.
            recordFailedLogin(email, clientAddress);
            throw new BadCredentialsException("Invalid username or password");
        } catch (BadCredentialsException wrongCredentialsException) {
            recordFailedLogin(email, clientAddress);
            throw wrongCredentialsException;
        }

        return userRepository.findUserByEmail(email)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));
    }

    private void recordFailedLogin(String email, String clientAddress) {
        eventPublisher.publishEvent(new SignInFailed());
        userRepository.findUserByEmail(email).map(User::getId)
                .ifPresent(userId -> loginAttemptService.recordPasswordFailure(userId, clientAddress));
    }

    public AuthResult verifyTwoFactor(String pendingToken, String code) {
        Long userId;
        try {
            if (!jwtUtil.isTwoFactorPendingToken(pendingToken)) {
                throw new BadCredentialsException("Invalid two-factor session");
            }
            userId = jwtUtil.extractUserId(pendingToken);
        } catch (JwtException exception) {
            throw new BadCredentialsException("Two-factor session expired, please log in again");
        }

        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        requireNotSuspended(user);
        if (!user.isTwoFactorEnabled()) {
            throw new BadCredentialsException("Two-factor authentication is not enabled for this account");
        }
        if (jwtUtil.extractTokenVersion(pendingToken) != user.getTokenVersion()) {
            throw new BadCredentialsException("Two-factor session expired, please log in again");
        }

        loginAttemptService.requireNotLocked(user);
        if (!twoFactorService.verifyLoginCode(user, code)) {
            loginAttemptService.recordFailure(user.getId());
            throw new BadCredentialsException("Invalid authentication code");
        }

        loginAttemptService.resetFailures(user);
        return issueTokens(user, false);
    }

    public void verifyEmail(String rawToken) {
        EmailVerificationToken token = emailVerificationTokenRepository.findByToken(TokenHasher.hash(rawToken))
                .orElseThrow(() -> new ResourceNotFoundException("Invalid verification token"));

        if (token.isExpired()) {
            emailVerificationTokenRepository.delete(token);
            throw new ResourceNotFoundException("Verification token expired, request a new one");
        }

        User user = token.getUser();
        requireNotSuspended(user);
        String pendingEmail = token.getPendingEmail();
        if (pendingEmail != null) {
            if (userRepository.existsUserByEmail(pendingEmail)) {
                emailVerificationTokenRepository.delete(token);
                throw new ConflictException("That email address is already in use");
            }
            user.setEmail(pendingEmail);
            // An address change signs every device out.
            refreshTokenRepository.deleteRefreshTokenByUser(user);
            revokeIssuedAccess(user);
        }
        user.setEmailVerified(true);
        userRepository.save(user);
        emailVerificationTokenRepository.delete(token);
    }

    public void resendVerificationEmail(String email) {
        userRepository.findUserByEmail(EmailAddresses.normalize(email))
                .filter(user -> !user.isEmailVerified())
                .ifPresent(this::sendVerificationEmail);
        // Uniform response prevents email enumeration.
    }

    public void requestPasswordReset(String email) {
        userRepository.findUserByEmail(EmailAddresses.normalize(email)).ifPresent(this::sendPasswordResetEmail);
        // Uniform response prevents email enumeration.
    }

    public void confirmPasswordReset(String rawToken, String newPassword) {
        PasswordResetToken token = passwordResetTokenRepository.findByToken(TokenHasher.hash(rawToken))
                .orElseThrow(() -> new ResourceNotFoundException("Invalid password reset token"));

        if (token.isUsed()) {
            throw new ConflictException("Password reset token already used");
        }
        if (token.isExpired()) {
            throw new ResourceNotFoundException("Password reset token expired, request a new one");
        }

        User user = token.getUser();
        user.setPassword(passwordEncoder.encode(newPassword));
        userRepository.save(user);

        token.setUsed(true);
        passwordResetTokenRepository.save(token);

        refreshTokenRepository.deleteRefreshTokenByUser(user);
        revokeIssuedAccess(user);
    }

    public AuthResult refreshTokens(String refreshToken) {
        RefreshToken storedToken = refreshTokenRepository.findByToken(TokenHasher.hash(refreshToken))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid refresh token"));

        if (storedToken.isExpired()) {
            refreshTokenRepository.delete(storedToken);
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Refresh token expired, please log in again");
        }

        User user = storedToken.getUser();
        requireNotSuspended(user);
        boolean rememberMe = storedToken.isRememberMe();
        UUID deviceId = storedToken.getDeviceId();
        settleRenewalsOfDevice(storedToken);

        return issueTokens(user, rememberMe, deviceId);
    }

    // Ends one device's session. Other devices keep their refresh token and renew their
    // access token with it.
    public void revokeRefreshToken(String refreshToken) {
        refreshTokenRepository.findByToken(TokenHasher.hash(refreshToken))
                .ifPresent(storedToken -> {
                    refreshTokenRepository.deleteByDeviceId(storedToken.getDeviceId());
                    revokeIssuedAccess(storedToken.getUser());
                });
    }

    private void requireNotSuspended(User user) {
        if (user.isSuspended()) {
            throw new AccountSuspendedException();
        }
    }

    private void revokeIssuedAccess(User user) {
        userRepository.incrementTokenVersion(user.getId());
        eventPublisher.publishEvent(new UserAccessRevokedEvent(user.getId()));
    }

    /** Counts a finished sign-in. A renewed token is not one. */
    public void recordSignIn() {
        eventPublisher.publishEvent(UsageEvent.of(AnalyticsEventType.LOGIN));
    }

    private AuthResult issueTokens(User user, boolean rememberMe) {
        recordSignIn();
        return issueTokens(user, rememberMe, UUID.randomUUID());
    }

    private AuthResult issueTokens(User user, boolean rememberMe, UUID deviceId) {
        String newAccessToken = jwtUtil.generateToken(user);
        String newRefreshToken = createAndSaveRefreshToken(user, rememberMe, deviceId);
        return new AuthResult(newAccessToken, newRefreshToken, user.getId(), user.getUsername(), user.getEmail(), rememberMe);
    }

    private void sendVerificationEmail(User user) {
        emailVerificationTokenRepository.deleteEmailVerificationTokenByUser(user);
        emailVerificationTokenRepository.flush();

        String rawToken = UUID.randomUUID().toString();
        EmailVerificationToken token = new EmailVerificationToken();
        token.setToken(TokenHasher.hash(rawToken));
        token.setUser(user);
        token.setExpiresAt(Instant.now().plusMillis(emailVerificationTokenExpirationMillis));
        emailVerificationTokenRepository.save(token);

        String verificationLink = frontendUrl + "/verify-email#token=" + rawToken;
        emailService.sendVerificationEmail(user.getEmail(), verificationLink);
    }

    private void sendPasswordResetEmail(User user) {
        passwordResetTokenRepository.deletePasswordResetTokenByUser(user);
        passwordResetTokenRepository.flush();

        String rawToken = UUID.randomUUID().toString();
        PasswordResetToken token = new PasswordResetToken();
        token.setToken(TokenHasher.hash(rawToken));
        token.setUser(user);
        token.setExpiresAt(Instant.now().plusMillis(passwordResetTokenExpirationMillis));
        passwordResetTokenRepository.save(token);

        String resetLink = frontendUrl + "/reset-password#token=" + rawToken;
        emailService.sendPasswordResetEmail(user.getEmail(), resetLink);
    }

    // The answer that carries a new token can get lost, for example when the server restarts or the page reloads.
    // So a token stays valid until the browser proves that it holds a newer one by using it. The older tokens of the
    // device then get a short grace window, because parallel requests can still carry them.
    private void settleRenewalsOfDevice(RefreshToken usedToken) {
        List<RefreshToken> deviceTokens =
                refreshTokenRepository.findByDeviceIdOrderByCreatedAtAscIdAsc(usedToken.getDeviceId());
        Instant graceEnd = Instant.now().plusSeconds(refreshReuseGraceSeconds);
        List<RefreshToken> supersededTokens = deviceTokens.stream()
                .filter(deviceToken -> deviceToken.getCreatedAt().isBefore(usedToken.getCreatedAt()))
                .filter(deviceToken -> graceEnd.isBefore(deviceToken.getExpiresAt()))
                .toList();
        supersededTokens.forEach(supersededToken -> supersededToken.setExpiresAt(graceEnd));
        refreshTokenRepository.saveAll(supersededTokens);

        List<Long> unusedRenewalIds = deviceTokens.stream()
                .filter(deviceToken -> deviceToken.getCreatedAt().isAfter(usedToken.getCreatedAt()))
                .map(RefreshToken::getId)
                .toList();
        int surplusCount = unusedRenewalIds.size() - (MAX_UNUSED_RENEWALS_PER_DEVICE - 1);
        if (surplusCount > 0) {
            refreshTokenRepository.deleteByIdIn(unusedRenewalIds.subList(0, surplusCount));
        }
    }

    // One device takes one place, however many of its renewals are still open.
    private void makeRoomForDevice(User user, UUID deviceId) {
        refreshTokenRepository.deleteByUserAndExpiresAtBefore(user, Instant.now());
        Map<UUID, Instant> lastRenewals = new LinkedHashMap<>();
        refreshTokenRepository.findByUserOrderByCreatedAtAscIdAsc(user).stream()
                .filter(storedToken -> !storedToken.getDeviceId().equals(deviceId))
                .forEach(storedToken -> lastRenewals.put(storedToken.getDeviceId(), storedToken.getCreatedAt()));
        int surplusCount = lastRenewals.size() - (maxRefreshTokensPerUser - 1);
        if (surplusCount > 0) {
            lastRenewals.entrySet().stream()
                    .sorted(Map.Entry.comparingByValue())
                    .limit(surplusCount)
                    .map(Map.Entry::getKey)
                    .forEach(refreshTokenRepository::deleteByDeviceId);
        }
    }

    @Modifying
    public String createAndSaveRefreshToken(User user, boolean rememberMe) {
        return createAndSaveRefreshToken(user, rememberMe, UUID.randomUUID());
    }

    private String createAndSaveRefreshToken(User user, boolean rememberMe, UUID deviceId) {
        requireNotSuspended(user);
        makeRoomForDevice(user, deviceId);
        String tokenValue = jwtUtil.generateRefreshToken();
        RefreshToken newToken = new RefreshToken();
        newToken.setToken(TokenHasher.hash(tokenValue));
        newToken.setUser(user);
        newToken.setDeviceId(deviceId);
        newToken.setRememberMe(rememberMe);
        long lifetimeSeconds = rememberMe
                ? jwtUtil.getRememberedRefreshExpirationSeconds()
                : jwtUtil.getRefreshExpirationSeconds();
        newToken.setExpiresAt(Instant.now().plusSeconds(lifetimeSeconds));
        refreshTokenRepository.save(newToken);
        return tokenValue;
    }
}
