package org.dariusturcu.backend.service;

import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.PlayerRepository;
import org.dariusturcu.backend.repository.SongRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.UserPrincipal;
import org.dariusturcu.backend.websocket.UserAccessRevokedEvent;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class UserServiceTest {

    private static final Long USER_ID = 10L;

    @Mock
    private UserRepository userRepository;
    @Mock
    private PlaylistService playlistService;
    @Mock
    private GroupService groupService;
    @Mock
    private PlayerRepository playerRepository;
    @Mock
    private SongRepository songRepository;
    @Mock
    private org.dariusturcu.backend.repository.SavedPlaylistRepository savedPlaylistRepository;
    @Mock
    private org.dariusturcu.backend.repository.ChatMessageRepository chatMessageRepository;
    @Mock
    private org.dariusturcu.backend.repository.TwoFactorBackupCodeRepository twoFactorBackupCodeRepository;
    @Mock
    private org.dariusturcu.backend.repository.RefreshTokenRepository refreshTokenRepository;
    @Mock
    private org.dariusturcu.backend.repository.PasswordResetTokenRepository passwordResetTokenRepository;
    @Mock
    private org.dariusturcu.backend.repository.EmailVerificationTokenRepository emailVerificationTokenRepository;
    @Mock
    private ApplicationEventPublisher eventPublisher;

    @InjectMocks
    private UserService userService;

    private User currentUser;

    @BeforeEach
    void setUp() {
        currentUser = new User();
        currentUser.setId(USER_ID);
        currentUser.setUsername("account-username");
        currentUser.setRole(Role.USER);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(new UserPrincipal(currentUser), null, null));
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void deletingTheAccountHandsPlaylistsAndTheGroupToTheirOwnersBeforeRemovingTheUser() {
        userService.deleteUser();

        org.mockito.InOrder order = org.mockito.Mockito.inOrder(playlistService, groupService, userRepository, eventPublisher);
        order.verify(playlistService).departFromAllPlaylists(currentUser);
        order.verify(groupService).removeMembershipOfDeletedUser(currentUser);
        order.verify(userRepository).delete(currentUser);
        order.verify(eventPublisher).publishEvent(new UserAccessRevokedEvent(USER_ID));
    }

    @Test
    void deleteUserClearsAttributionOnEverySongTheySubmittedInsteadOfBlockingDeletion() {
        Song firstSong = new Song();
        Song secondSong = new Song();
        firstSong.setAddedBy(currentUser);
        secondSong.setAddedBy(currentUser);
        when(songRepository.findByAddedById(USER_ID)).thenReturn(List.of(firstSong, secondSong));

        userService.deleteUser();

        assertThat(firstSong.getAddedBy()).isNull();
        assertThat(secondSong.getAddedBy()).isNull();
        verify(songRepository).saveAll(List.of(firstSong, secondSong));
        verify(userRepository).delete(currentUser);
    }

    @Test
    void deleteUserIsRejectedWhileTheUserIsAPlayerInAnActiveGameSession() {
        when(playerRepository.existsByUserId(USER_ID)).thenReturn(true);

        assertThatThrownBy(() -> userService.deleteUser()).isInstanceOf(ConflictException.class);

        verify(userRepository, never()).delete(any());
        verify(songRepository, never()).saveAll(any());
        verifyNoInteractions(playlistService, groupService);
    }
}
