package org.dariusturcu.backend.controller;

import org.dariusturcu.backend.model.session.SessionStatus;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.time.Clock;
import java.time.Instant;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class DeployReadinessControllerTest {

    private static final Instant START = Instant.parse("2026-12-31T22:00:00Z");
    private static final String GAMES_RUNNING_ANSWER = "{\"gamesRunning\":true}";
    private static final String NO_GAMES_ANSWER = "{\"gamesRunning\":false}";

    private final GameSessionRepository gameSessionRepository = mock(GameSessionRepository.class);
    private final Clock clock = mock(Clock.class);
    private final MockMvc mockMvc = MockMvcBuilders
            .standaloneSetup(new DeployReadinessController(gameSessionRepository, clock)).build();

    private void expectAnswer(String expectedAnswer) throws Exception {
        mockMvc.perform(get(DeployReadinessController.PATH))
                .andExpect(status().isOk())
                .andExpect(content().string(expectedAnswer));
    }

    @Test
    void reportsARunningGameWithoutACount() throws Exception {
        when(clock.instant()).thenReturn(START);
        when(gameSessionRepository.countByStatus(SessionStatus.IN_PROGRESS)).thenReturn(3L);

        expectAnswer(GAMES_RUNNING_ANSWER);
    }

    @Test
    void readsTheDatabaseAgainOnlyAfterTheCacheEnds() throws Exception {
        when(gameSessionRepository.countByStatus(SessionStatus.IN_PROGRESS)).thenReturn(1L, 0L);
        when(clock.instant()).thenReturn(START);
        expectAnswer(GAMES_RUNNING_ANSWER);
        expectAnswer(GAMES_RUNNING_ANSWER);
        verify(gameSessionRepository, times(1)).countByStatus(SessionStatus.IN_PROGRESS);

        when(clock.instant()).thenReturn(START.plus(DeployReadinessController.CACHE_DURATION));
        expectAnswer(NO_GAMES_ANSWER);
    }
}
