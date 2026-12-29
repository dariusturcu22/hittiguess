package org.dariusturcu.backend.service;

import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.exception.ResourceType;
import org.dariusturcu.backend.history.AccountHistoryDeleted;
import org.dariusturcu.backend.model.mapper.UserMapper;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.user.UpdateUserRequest;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.model.user.UserDetailDTO;
import org.dariusturcu.backend.repository.ChatMessageRepository;
import org.dariusturcu.backend.repository.EmailVerificationTokenRepository;
import org.dariusturcu.backend.repository.PasswordResetTokenRepository;
import org.dariusturcu.backend.repository.PlayerRepository;
import org.dariusturcu.backend.repository.PlaylistMembershipRepository;
import org.dariusturcu.backend.repository.RefreshTokenRepository;
import org.dariusturcu.backend.repository.SavedPlaylistRepository;
import org.dariusturcu.backend.repository.SongRepository;
import org.dariusturcu.backend.repository.TwoFactorBackupCodeRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.util.SecurityUtils;
import org.dariusturcu.backend.websocket.SessionEventType;
import org.dariusturcu.backend.websocket.UserAccessRevokedEvent;
import org.dariusturcu.backend.websocket.UsernameChangedEvent;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/** The account itself: reading, renaming and deleting it. Playlists and groups own their own rules. */
@Service
@Transactional
@RequiredArgsConstructor
public class UserService {

    private final UserRepository userRepository;
    private final UserMapper userMapper;
    private final PlaylistService playlistService;
    private final GroupService groupService;
    private final PlayerRepository playerRepository;
    private final PlaylistMembershipRepository playlistMembershipRepository;
    private final GameSessionStore gameSessionStore;
    private final SongRepository songRepository;
    private final SavedPlaylistRepository savedPlaylistRepository;
    private final ChatMessageRepository chatMessageRepository;
    private final TwoFactorBackupCodeRepository twoFactorBackupCodeRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final PasswordResetTokenRepository passwordResetTokenRepository;
    private final EmailVerificationTokenRepository emailVerificationTokenRepository;
    private final ApplicationEventPublisher eventPublisher;

    @Transactional(readOnly = true)
    public UserDetailDTO getCurrentUser() {
        User contextUser = SecurityUtils.getCurrentUser();
        User user = userRepository.findById(contextUser.getId())
                .orElseThrow(() -> new RuntimeException("User not found"));
        return toDetailDTO(user);
    }

    @Transactional(readOnly = true)
    public UserDetailDTO getUserById(Long userId) {
        if (!SecurityUtils.isCurrentUser(userId)) {
            throw new AccessDeniedException("Access denied");
        }
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.USER, userId));
        return toDetailDTO(user);
    }

    public UserDetailDTO updateUser(UpdateUserRequest request) {
        User user = SecurityUtils.getCurrentUser();

        if (request.username() != null
                && userRepository.existsUserByUsername(request.username())
                && !user.getUsername().equalsIgnoreCase(request.username())) {
            throw new ConflictException("Username or email already in use");
        }

        String oldUsername = user.getUsername();
        if (request.username() != null) {
            user.setUsername(request.username());
        }

        UserDetailDTO updatedUser = toDetailDTO(userRepository.save(user));
        if (request.username() != null && !request.username().equals(oldUsername)) {
            showNewUsername(user.getId(), oldUsername, request.username());
        }
        return updatedUser;
    }

    /** Copies the new username to the playlists, the lobby and the running games of the user, and tells the people there. */
    private void showNewUsername(Long userId, String oldUsername, String newUsername) {
        playlistMembershipRepository.replaceUsernameAsDisplayName(userId, oldUsername, newUsername);
        // A game action locks the session before the group, so the name change keeps that order.
        List<Long> sessionIds = playerRepository.findSessionIdsByUserId(userId);
        sessionIds.forEach(gameSessionStore::lockAndGetSession);
        playerRepository.replaceUsernameAsDisplayName(userId, oldUsername, newUsername);
        sessionIds.forEach(sessionId -> gameSessionStore.publishSessionEvent(
                SessionEventType.PLAYER_NAME_CHANGED, gameSessionStore.getSession(sessionId)));
        groupService.changeMemberUsername(userId, oldUsername, newUsername);
        eventPublisher.publishEvent(new UsernameChangedEvent(userId));
    }

    public void markHowToPlaySeen() {
        userRepository.markHowToPlaySeen(SecurityUtils.getCurrentUser().getId());
    }

    public void acceptCurrentTerms() {
        userRepository.recordTermsAcceptance(
                SecurityUtils.getCurrentUser().getId(),
                org.dariusturcu.backend.model.user.TermsVersion.CURRENT,
                java.time.Instant.now());
    }

    public void deleteUser() {
        deleteAccount(SecurityUtils.getCurrentUser());
    }

    // The caller is responsible for proving that the request comes from this account.
    public void deleteAccount(User user) {

        // Active session rows reference Player until session purge.
        if (playerRepository.existsByUserId(user.getId())) {
            throw new ConflictException("Leave your active game before deleting your account");
        }

        List<Song> submittedSongs = songRepository.findByAddedById(user.getId());
        submittedSongs.forEach(song -> song.setAddedBy(null));
        songRepository.saveAll(submittedSongs);

        playlistService.departFromAllPlaylists(user);
        chatMessageRepository.deleteBySenderId(user.getId());
        savedPlaylistRepository.deleteByUserId(user.getId());
        twoFactorBackupCodeRepository.deleteByUser(user);
        refreshTokenRepository.deleteRefreshTokenByUser(user);
        passwordResetTokenRepository.deletePasswordResetTokenByUser(user);
        emailVerificationTokenRepository.deleteEmailVerificationTokenByUser(user);
        groupService.removeMembershipOfDeletedUser(user);

        eventPublisher.publishEvent(new AccountHistoryDeleted(user.getId()));
        userRepository.delete(user);
        eventPublisher.publishEvent(new UserAccessRevokedEvent(user.getId()));
    }

    private UserDetailDTO toDetailDTO(User user) {
        return userMapper.toDetailDTO(user, playlistService.getPlaylistSummaries(user.getId()));
    }
}
