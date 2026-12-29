package org.dariusturcu.backend.controller;

import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.lenient;
import org.dariusturcu.backend.model.session.StoredSessionResults;
import java.util.Optional;
import org.mockito.ArgumentCaptor;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.model.mapper.SessionMapper;
import org.dariusturcu.backend.model.session.PlayerResultDTO;
import org.dariusturcu.backend.model.session.SessionResultsDTO;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.StoredSessionResultsRepository;
import org.dariusturcu.backend.security.UserPrincipal;
import org.dariusturcu.backend.service.GameSessionService;
import org.dariusturcu.backend.service.GroupService;
import org.dariusturcu.backend.service.SessionResultsStore;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import tools.jackson.databind.json.JsonMapper;

import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class GameSessionResultsAccessTest {

    private static final Long GROUP_ID = 7L;
    private static final Long PLAYER_USER_ID = 11L;
    private static final Long OUTSIDER_USER_ID = 99L;
    private static final Long GROUP_WITHOUT_RESULTS_ID = 8L;

    @Mock
    private GameSessionService gameSessionService;
    @Mock
    private GroupService groupService;
    @Mock
    private SessionMapper sessionMapper;
    @Mock
    private StoredSessionResultsRepository storedSessionResultsRepository;

    private GameSessionController controller;
    private SessionResultsDTO results;

    @BeforeEach
    void setUp() {
        SessionResultsStore resultsStore = new SessionResultsStore(storedSessionResultsRepository, JsonMapper.builder().build());
        results = new SessionResultsDTO(GROUP_ID, List.of(new PlayerResultDTO(1L, "Winner", 5, 1, null, 0)), List.of(), List.of());
        resultsStore.store(GROUP_ID, results, Set.of(PLAYER_USER_ID));
        ArgumentCaptor<StoredSessionResults> savedResults = ArgumentCaptor.forClass(StoredSessionResults.class);
        verify(storedSessionResultsRepository).save(savedResults.capture());
        lenient().when(storedSessionResultsRepository.findById(GROUP_ID)).thenReturn(Optional.of(savedResults.getValue()));
        controller = new GameSessionController(gameSessionService, sessionMapper, resultsStore, groupService,
                org.mockito.Mockito.mock(org.dariusturcu.backend.history.PlayerCountService.class));
    }

    @AfterEach
    void clearAuthentication() {
        SecurityContextHolder.clearContext();
    }

    private void authenticateAs(Long userId) {
        User user = new User();
        user.setId(userId);
        user.setUsername("user-" + userId);
        user.setRole(Role.USER);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(new UserPrincipal(user), null, null));
    }

    @Test
    void aPlayerOfTheSessionCanReadItsResults() {
        authenticateAs(PLAYER_USER_ID);

        assertThat(controller.getResults(GROUP_ID).getBody()).isEqualTo(results);
    }

    @Test
    void theTvOfTheGroupCanReadItsResults() {
        authenticateAs(OUTSIDER_USER_ID);
        when(groupService.isTvOfGroup(GROUP_ID, OUTSIDER_USER_ID)).thenReturn(true);

        assertThat(controller.getResults(GROUP_ID).getBody()).isEqualTo(results);
    }

    @Test
    void someoneWhoDidntPlayIsRefused() {
        authenticateAs(OUTSIDER_USER_ID);

        assertThatThrownBy(() -> controller.getResults(GROUP_ID))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void aGroupWithNoCompletedSessionHasNoResults() {
        authenticateAs(PLAYER_USER_ID);

        assertThatThrownBy(() -> controller.getResults(GROUP_WITHOUT_RESULTS_ID))
                .isInstanceOf(ResourceNotFoundException.class);
    }
}
