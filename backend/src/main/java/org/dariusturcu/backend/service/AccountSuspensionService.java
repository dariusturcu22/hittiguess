package org.dariusturcu.backend.service;

import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.exception.ResourceType;
import org.dariusturcu.backend.model.moderation.ContentReportStatus;
import org.dariusturcu.backend.model.moderation.ContentReportTargetType;
import org.dariusturcu.backend.model.moderation.SuspendedAccountDTO;
import org.dariusturcu.backend.model.user.AuthProvider;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.ContentReportRepository;
import org.dariusturcu.backend.repository.RefreshTokenRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.util.SecurityUtils;
import org.dariusturcu.backend.websocket.UserAccessRevokedEvent;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;

/**
 * Suspends and restores accounts, guests included. A suspended account cannot sign in or use any
 * issued token, and its open sockets close. Lifting a suspension restores sign-in only: sessions
 * that existed before stay ended.
 */
@Service
@RequiredArgsConstructor
@Transactional
public class AccountSuspensionService {

    private static final String OWN_ACCOUNT_MESSAGE = "You cannot suspend your own account";
    private static final String ADMIN_ACCOUNT_MESSAGE = "An admin account cannot be suspended";
    private static final String ALREADY_SUSPENDED_MESSAGE = "This account is already suspended";
    private static final String NOT_SUSPENDED_MESSAGE = "This account is not suspended";

    private final UserRepository userRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final ContentReportRepository contentReportRepository;
    private final ApplicationEventPublisher eventPublisher;

    public void suspend(Long userId) {
        if (SecurityUtils.getCurrentUser().getId().equals(userId)) {
            throw new ConflictException(OWN_ACCOUNT_MESSAGE);
        }
        User target = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.USER, userId));
        // Admins cannot lock each other out.
        if (target.getRole() == Role.ADMIN) {
            throw new ConflictException(ADMIN_ACCOUNT_MESSAGE);
        }
        Instant suspendedAt = Instant.now();
        // Suspending is the action on a reported account, so those reports close with it.
        contentReportRepository
                .findByTargetTypeAndTargetIdAndStatus(ContentReportTargetType.USER, userId, ContentReportStatus.OPEN)
                .forEach(report -> report.close(ContentReportStatus.UPHELD, suspendedAt));
        if (userRepository.markSuspended(userId, suspendedAt) == 0) {
            throw new ConflictException(ALREADY_SUSPENDED_MESSAGE);
        }
        endSessions(userId);
    }

    public void unsuspend(Long userId) {
        requireAccount(userId);
        if (userRepository.clearSuspension(userId) == 0) {
            throw new ConflictException(NOT_SUSPENDED_MESSAGE);
        }
        // Removes anything a sign-in that raced the suspension may have left behind.
        endSessions(userId);
    }

    @Transactional(readOnly = true)
    public List<SuspendedAccountDTO> suspendedAccounts() {
        return userRepository.findBySuspendedAtIsNotNullOrderBySuspendedAtDescIdDesc().stream()
                .map(user -> new SuspendedAccountDTO(
                        user.getId(),
                        user.getUsername(),
                        user.getAuthProvider() == AuthProvider.GUEST,
                        user.getSuspendedAt()))
                .toList();
    }

    private void requireAccount(Long userId) {
        if (!userRepository.existsById(userId)) {
            throw new ResourceNotFoundException(ResourceType.USER, userId);
        }
    }

    private void endSessions(Long userId) {
        userRepository.incrementTokenVersion(userId);
        User user = userRepository.getReferenceById(userId);
        refreshTokenRepository.deleteRefreshTokenByUser(user);
        eventPublisher.publishEvent(new UserAccessRevokedEvent(userId));
    }
}
