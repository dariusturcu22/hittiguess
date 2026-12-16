package org.dariusturcu.backend.controller;

import org.dariusturcu.backend.model.session.PlaceBetRequest;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.security.UserPrincipal;
import org.dariusturcu.backend.service.GameSessionService;
import org.junit.jupiter.api.Test;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import tools.jackson.databind.json.JsonMapper;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

class GameActionRateLimitTest {

    private static final Long SESSION_ID = 1L;

    private final GameSessionService gameSessionService = mock(GameSessionService.class);
    private final SimpMessagingTemplate messagingTemplate = mock(SimpMessagingTemplate.class);
    private final GameActionController controller =
            new GameActionController(gameSessionService, messagingTemplate, JsonMapper.builder().build());

    private Authentication player(Long userId) {
        User user = new User();
        user.setId(userId);
        user.setUsername("player-" + userId);
        user.setRole(Role.USER);
        return new UsernamePasswordAuthenticationToken(new UserPrincipal(user), null, null);
    }

    @Test
    void actionsPastTheLimitShareOneBucketAndNeverReachTheGame() {
        Authentication firstPlayer = player(10L);
        for (int action = 0; action < GameActionController.MAXIMUM_ACTIONS_PER_WINDOW; action++) {
            controller.skipBetting(SESSION_ID, firstPlayer);
        }

        controller.placeBet(SESSION_ID, new PlaceBetRequest(0), firstPlayer);

        verify(gameSessionService, times(GameActionController.MAXIMUM_ACTIONS_PER_WINDOW)).skipBetting(SESSION_ID, 10L);
        verify(gameSessionService, times(0)).placeBet(any(), any(), eq(0));
        verify(messagingTemplate).convertAndSendToUser(
                eq(firstPlayer.getName()), anyString(), contains(GameActionController.TOO_MANY_ACTIONS_MESSAGE));
    }

    @Test
    void anotherPlayerKeepsTheirOwnBucket() {
        Authentication firstPlayer = player(10L);
        for (int action = 0; action <= GameActionController.MAXIMUM_ACTIONS_PER_WINDOW; action++) {
            controller.skipBetting(SESSION_ID, firstPlayer);
        }

        controller.skipBetting(SESSION_ID, player(11L));

        verify(gameSessionService).skipBetting(SESSION_ID, 11L);
    }
}
