package org.dariusturcu.backend.service;

import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.UserPrincipal;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ChatMuteServiceTest {

    private static final long ADMIN_ID = 1L;
    private static final long OTHER_ADMIN_ID = 2L;
    private static final long USER_ID = 3L;

    @Mock
    private UserRepository userRepository;

    @InjectMocks
    private ChatMuteService chatMuteService;

    @BeforeEach
    void setUp() {
        User actingAdmin = userWith(ADMIN_ID, Role.ADMIN);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(new UserPrincipal(actingAdmin), null, null));
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void muteRefusesSelfMute() {
        assertThatThrownBy(() -> chatMuteService.mute(ADMIN_ID))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("your own chat");
        verify(userRepository, never()).updateChatMuted(anyLong(), anyBoolean());
    }

    @Test
    void muteRefusesAnotherAdmin() {
        when(userRepository.findById(OTHER_ADMIN_ID)).thenReturn(Optional.of(userWith(OTHER_ADMIN_ID, Role.ADMIN)));

        assertThatThrownBy(() -> chatMuteService.mute(OTHER_ADMIN_ID))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("admin account");
        verify(userRepository, never()).updateChatMuted(anyLong(), anyBoolean());
    }

    @Test
    void muteUpdatesARegularAccountAndRejectsWhenAlreadyMuted() {
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(userWith(USER_ID, Role.USER)));
        when(userRepository.updateChatMuted(USER_ID, true)).thenReturn(1, 0);

        chatMuteService.mute(USER_ID);
        verify(userRepository).updateChatMuted(USER_ID, true);

        assertThatThrownBy(() -> chatMuteService.mute(USER_ID))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("already muted");
    }

    private static User userWith(long userId, Role role) {
        User user = new User();
        user.setId(userId);
        user.setUsername("user-" + userId);
        user.setRole(role);
        return user;
    }
}
