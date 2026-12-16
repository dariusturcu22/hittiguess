package org.dariusturcu.backend.service;

import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.BadCredentialsException;

import java.time.Instant;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class LoginAttemptServiceTest {

    private static final long USER_ID = 1L;
    private static final String FIRST_ADDRESS = "192.0.2.10";
    private static final String SECOND_ADDRESS = "198.51.100.20";
    private static final long LOCK_REMAINING_SECONDS = 60;
    private static final long LOCK_EXPIRED_SECONDS_AGO = 1;

    @Mock
    private UserRepository userRepository;

    private LoginAttemptService loginAttemptService;
    private User user;

    @BeforeEach
    void setUp() {
        loginAttemptService = new LoginAttemptService(userRepository);
        user = new User();
        user.setId(USER_ID);
    }

    @Test
    void anAccountWithNoLockIsAllowed() {
        assertThatCode(() -> loginAttemptService.requireNotLocked(user)).doesNotThrowAnyException();
    }

    @Test
    void anAccountLockedUntilALaterTimeIsRefused() {
        user.setLoginLockedUntil(Instant.now().plusSeconds(LOCK_REMAINING_SECONDS));

        assertThatThrownBy(() -> loginAttemptService.requireNotLocked(user))
                .isInstanceOf(BadCredentialsException.class)
                .hasMessage("Invalid username or password");
    }

    @Test
    void isLockedReportsAnActiveLockAndIgnoresAnExpiredOne() {
        assertThat(loginAttemptService.isLocked(user)).isFalse();

        user.setLoginLockedUntil(Instant.now().plusSeconds(LOCK_REMAINING_SECONDS));
        assertThat(loginAttemptService.isLocked(user)).isTrue();

        user.setLoginLockedUntil(Instant.now().minusSeconds(LOCK_EXPIRED_SECONDS_AGO));
        assertThat(loginAttemptService.isLocked(user)).isFalse();
    }

    @Test
    void anExpiredLockNoLongerRefuses() {
        user.setLoginLockedUntil(Instant.now().minusSeconds(LOCK_EXPIRED_SECONDS_AGO));

        assertThatCode(() -> loginAttemptService.requireNotLocked(user)).doesNotThrowAnyException();
    }

    @Test
    void failuresBelowTheLimitCountUpWithoutLocking() {
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user));

        for (int attempt = 1; attempt < LoginAttemptService.MAX_FAILED_ATTEMPTS; attempt++) {
            loginAttemptService.recordFailure(USER_ID);
        }

        assertThat(user.getFailedLoginAttempts()).isEqualTo(LoginAttemptService.MAX_FAILED_ATTEMPTS - 1);
        assertThat(user.getLoginLockedUntil()).isNull();
    }

    @Test
    void reachingTheLimitLocksTheAccountForTheCoolDownAndStartsTheCountAgain() {
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user));
        Instant beforeLock = Instant.now();

        for (int attempt = 0; attempt < LoginAttemptService.MAX_FAILED_ATTEMPTS; attempt++) {
            loginAttemptService.recordFailure(USER_ID);
        }

        assertThat(user.getFailedLoginAttempts()).isZero();
        assertThat(user.getLoginLockedUntil())
                .isAfterOrEqualTo(beforeLock.plus(LoginAttemptService.LOCKOUT_DURATION));
        assertThatThrownBy(() -> loginAttemptService.requireNotLocked(user))
                .isInstanceOf(BadCredentialsException.class)
                .hasMessage("Invalid username or password");
    }

    @Test
    void resetClearsTheCountAndTheLock() {
        user.setFailedLoginAttempts(LoginAttemptService.MAX_FAILED_ATTEMPTS - 1);
        user.setLoginLockedUntil(Instant.now().plusSeconds(LOCK_REMAINING_SECONDS));

        loginAttemptService.resetFailures(user);

        assertThat(user.getFailedLoginAttempts()).isZero();
        assertThat(user.getLoginLockedUntil()).isNull();
    }

    @Test
    void passwordFailuresLockOnlyTheAddressThatMadeThem() {
        for (int attempt = 0; attempt < LoginAttemptService.MAX_FAILED_ATTEMPTS; attempt++) {
            loginAttemptService.recordPasswordFailure(USER_ID, FIRST_ADDRESS);
        }

        assertThatThrownBy(() -> loginAttemptService.requirePasswordNotLocked(USER_ID, FIRST_ADDRESS))
                .isInstanceOf(BadCredentialsException.class)
                .hasMessage("Invalid username or password");
        assertThatCode(() -> loginAttemptService.requirePasswordNotLocked(USER_ID, SECOND_ADDRESS))
                .doesNotThrowAnyException();
        assertThatCode(() -> loginAttemptService.requireNotLocked(user)).doesNotThrowAnyException();
    }

    @Test
    void passwordFailuresBelowTheLimitDoNotLock() {
        for (int attempt = 1; attempt < LoginAttemptService.MAX_FAILED_ATTEMPTS; attempt++) {
            loginAttemptService.recordPasswordFailure(USER_ID, FIRST_ADDRESS);
        }

        assertThatCode(() -> loginAttemptService.requirePasswordNotLocked(USER_ID, FIRST_ADDRESS))
                .doesNotThrowAnyException();
    }

    @Test
    void aSuccessfulPasswordClearsTheCountOfItsAddress() {
        for (int attempt = 1; attempt < LoginAttemptService.MAX_FAILED_ATTEMPTS; attempt++) {
            loginAttemptService.recordPasswordFailure(USER_ID, FIRST_ADDRESS);
        }

        loginAttemptService.resetPasswordFailures(USER_ID, FIRST_ADDRESS);
        loginAttemptService.recordPasswordFailure(USER_ID, FIRST_ADDRESS);

        assertThatCode(() -> loginAttemptService.requirePasswordNotLocked(USER_ID, FIRST_ADDRESS))
                .doesNotThrowAnyException();
    }

    @Test
    void recordingAnotherPasswordFailureWhileLockedPreservesTheLockout() {
        for (int attempt = 0; attempt < LoginAttemptService.MAX_FAILED_ATTEMPTS; attempt++) {
            loginAttemptService.recordPasswordFailure(USER_ID, FIRST_ADDRESS);
        }

        loginAttemptService.recordPasswordFailure(USER_ID, FIRST_ADDRESS);

        assertThatThrownBy(() -> loginAttemptService.requirePasswordNotLocked(USER_ID, FIRST_ADDRESS))
                .isInstanceOf(BadCredentialsException.class)
                .hasMessage("Invalid username or password");
    }
}
