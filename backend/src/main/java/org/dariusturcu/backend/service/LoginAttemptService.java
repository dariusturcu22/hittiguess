package org.dariusturcu.backend.service;

import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.UserRepository;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import lombok.extern.slf4j.Slf4j;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicReference;

// Cool-down after too many consecutive failures, on top of the per-IP request limit.
// Password failures are counted per account and client address, and are held in memory.
// Two-factor failures are counted per account, because they need the password or a session
// first. An account failure is written in its own transaction: the request that records one
// always fails right after, and must not roll the count back with it.
@Slf4j
@Service
@RequiredArgsConstructor
public class LoginAttemptService {

    static final int MAX_FAILED_ATTEMPTS = 5;
    static final Duration LOCKOUT_DURATION = Duration.ofMinutes(15);
    private static final String INVALID_CREDENTIALS_MESSAGE = "Invalid username or password";

    private final UserRepository userRepository;
    private final Map<AddressedAccount, PasswordAttempts> passwordAttempts = new ConcurrentHashMap<>();
    private final AtomicReference<Instant> lastSweep = new AtomicReference<>(Instant.now());

    private record AddressedAccount(Long userId, String clientAddress) {
    }

    private record PasswordAttempts(int failures, Instant lockedUntil, Instant lastFailureAt) {
        private boolean isLockedAt(Instant moment) {
            return lockedUntil != null && lockedUntil.isAfter(moment);
        }

        private boolean isStaleAt(Instant moment) {
            return !lastFailureAt.plus(LOCKOUT_DURATION).isAfter(moment);
        }
    }

    public void requirePasswordNotLocked(Long userId, String clientAddress) {
        PasswordAttempts attempts = passwordAttempts.get(new AddressedAccount(userId, clientAddress));
        if (attempts != null && attempts.isLockedAt(Instant.now())) {
            refuseLockedSignIn();
        }
    }

    public void recordPasswordFailure(Long userId, String clientAddress) {
        Instant now = Instant.now();
        removeStaleAttempts(now);
        passwordAttempts.compute(new AddressedAccount(userId, clientAddress), (account, previous) -> {
            if (previous != null && previous.isLockedAt(now)) {
                return previous;
            }
            int failures = previous == null || previous.isStaleAt(now) ? 1 : previous.failures() + 1;
            if (failures >= MAX_FAILED_ATTEMPTS) {
                return new PasswordAttempts(0, now.plus(LOCKOUT_DURATION), now);
            }
            return new PasswordAttempts(failures, null, now);
        });
    }

    public void resetPasswordFailures(Long userId, String clientAddress) {
        passwordAttempts.remove(new AddressedAccount(userId, clientAddress));
    }

    private void removeStaleAttempts(Instant now) {
        Instant previousSweep = lastSweep.get();
        if (previousSweep.plus(LOCKOUT_DURATION).isAfter(now) || !lastSweep.compareAndSet(previousSweep, now)) {
            return;
        }
        passwordAttempts.values().removeIf(attempts -> attempts.isStaleAt(now));
    }

    // A locked account answers exactly like wrong credentials, so the response never
    // reveals that an address has an account or that someone is hammering it.
    public void requireNotLocked(User user) {
        if (isLocked(user)) {
            refuseLockedSignIn();
        }
    }

    private void refuseLockedSignIn() {
        log.warn("Sign-in refused because of repeated failures");
        throw new BadCredentialsException(INVALID_CREDENTIALS_MESSAGE);
    }

    public boolean isLocked(User user) {
        Instant lockedUntil = user.getLoginLockedUntil();
        return lockedUntil != null && lockedUntil.isAfter(Instant.now());
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void recordFailure(Long userId) {
        userRepository.findById(userId).ifPresent(user -> {
            int failedAttempts = user.getFailedLoginAttempts() + 1;
            if (failedAttempts >= MAX_FAILED_ATTEMPTS) {
                user.setLoginLockedUntil(Instant.now().plus(LOCKOUT_DURATION));
                failedAttempts = 0;
            }
            user.setFailedLoginAttempts(failedAttempts);
            userRepository.save(user);
        });
    }

    // Runs inside the successful login's own transaction, on the same managed user, so the
    // reset commits together with whatever else that login changed on the row.
    public void resetFailures(User user) {
        user.setFailedLoginAttempts(0);
        user.setLoginLockedUntil(null);
    }
}
