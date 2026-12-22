package org.dariusturcu.backend.service;

import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.PlayerRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.util.JwtUtil;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SuspendedAccountAccessServiceTest {

    private static final long USER_ID = 3L;
    private static final String TOKEN = "data-token";

    @Mock
    private UserRepository userRepository;
    @Mock
    private PlayerRepository playerRepository;
    @Mock
    private UserService userService;
    @Mock
    private JwtUtil jwtUtil;
    @InjectMocks
    private SuspendedAccountAccessService suspendedAccountAccessService;

    @Test
    void deletionWaitsWhileTheAccountIsStillInAGame() {
        User user = new User();
        user.setId(USER_ID);
        user.setSuspendedAt(Instant.now());
        when(jwtUtil.isAccountDataToken(TOKEN)).thenReturn(true);
        when(jwtUtil.extractUserId(TOKEN)).thenReturn(USER_ID);
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user));
        when(playerRepository.existsByUserId(USER_ID)).thenReturn(true);

        assertThatThrownBy(() -> suspendedAccountAccessService.deleteAccount(TOKEN))
                .isInstanceOf(ConflictException.class);
        verify(userService, never()).deleteAccount(any());
    }
}
