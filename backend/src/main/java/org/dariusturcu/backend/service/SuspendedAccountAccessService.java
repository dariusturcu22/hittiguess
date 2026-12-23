package org.dariusturcu.backend.service;

import io.jsonwebtoken.JwtException;
import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.model.auth.SuspendedSignInResponse;
import org.dariusturcu.backend.model.user.PersonalDataExportDTO;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.PlayerRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.util.JwtUtil;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.function.Predicate;

/**
 * The only two things a suspended account can still do: export its data and delete itself. A
 * proven identity yields a short-lived data token that no other route accepts. It never creates a
 * session, and lifting the suspension voids it.
 */
@Service
@RequiredArgsConstructor
@Transactional
public class SuspendedAccountAccessService {

    private static final String NOT_SUSPENDED_MESSAGE = "This account is not suspended. Log in as usual.";
    private static final String IN_A_GAME_MESSAGE = "Your account is still in a game. Try again after the game ends.";
    private static final String INVALID_TOKEN_MESSAGE = "Invalid or expired token";

    private final AuthService authService;
    private final TwoFactorService twoFactorService;
    private final LoginAttemptService loginAttemptService;
    private final PersonalDataExportService personalDataExportService;
    private final UserService userService;
    private final UserRepository userRepository;
    private final PlayerRepository playerRepository;
    private final JwtUtil jwtUtil;

    public SuspendedSignInResponse signIn(String email, String password, String clientAddress) {
        User user = authService.authenticatePassword(email, password, clientAddress);
        // Checked after the password, so only the account holder learns the account's state.
        if (!user.isSuspended()) {
            throw new ConflictException(NOT_SUSPENDED_MESSAGE);
        }
        loginAttemptService.resetPasswordFailures(user.getId(), clientAddress);
        if (user.isTwoFactorEnabled()) {
            return new SuspendedSignInResponse(null, jwtUtil.generateSuspendedTwoFactorPendingToken(user));
        }
        loginAttemptService.resetFailures(user);
        return new SuspendedSignInResponse(jwtUtil.generateAccountDataToken(user), null);
    }

    public SuspendedSignInResponse verifyTwoFactor(String pendingToken, String code) {
        User user = requireSuspendedAccount(pendingToken, jwtUtil::isSuspendedTwoFactorPendingToken);
        loginAttemptService.requireNotLocked(user);
        if (!user.isTwoFactorEnabled() || !twoFactorService.verifyLoginCode(user, code)) {
            loginAttemptService.recordFailure(user.getId());
            throw new BadCredentialsException("Invalid authentication code");
        }
        loginAttemptService.resetFailures(user);
        return new SuspendedSignInResponse(jwtUtil.generateAccountDataToken(user), null);
    }

    public PersonalDataExportDTO exportData(String accountDataToken) {
        User user = requireSuspendedAccount(accountDataToken, jwtUtil::isAccountDataToken);
        return personalDataExportService.exportAccount(user.getId());
    }

    public void deleteAccount(String accountDataToken) {
        User user = requireSuspendedAccount(accountDataToken, jwtUtil::isAccountDataToken);
        // A suspended player cannot leave a game, so deletion waits for it to end.
        if (playerRepository.existsByUserId(user.getId())) {
            throw new ConflictException(IN_A_GAME_MESSAGE);
        }
        userService.deleteAccount(user);
    }

    private User requireSuspendedAccount(String token, Predicate<String> hasExpectedType) {
        Long userId;
        int tokenVersion;
        try {
            if (!hasExpectedType.test(token)) {
                throw new BadCredentialsException(INVALID_TOKEN_MESSAGE);
            }
            userId = jwtUtil.extractUserId(token);
            tokenVersion = jwtUtil.extractTokenVersion(token);
        } catch (JwtException | IllegalArgumentException exception) {
            throw new BadCredentialsException(INVALID_TOKEN_MESSAGE);
        }
        return userRepository.findById(userId)
                .filter(user -> user.isSuspended() && user.getTokenVersion() == tokenVersion)
                .orElseThrow(() -> new BadCredentialsException(INVALID_TOKEN_MESSAGE));
    }
}
