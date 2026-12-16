package org.dariusturcu.backend.controller;

import org.dariusturcu.backend.exception.GlobalExceptionHandler;
import org.dariusturcu.backend.model.admin.AdminAuditAction;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.dariusturcu.backend.security.AdminAccessGuard;
import org.dariusturcu.backend.security.UserPrincipal;
import org.dariusturcu.backend.service.AdminAuditService;
import org.dariusturcu.backend.service.GameSessionAdmissionGuard;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AdminAdmissionControllerTest {

    private static final String ADMISSION_PATH = "/api/admin/admission";
    private static final int MAXIMUM_ACTIVE_GAMES = 50;

    private final GameSessionAdmissionGuard admissionGuard =
            new GameSessionAdmissionGuard(mock(GameSessionRepository.class), MAXIMUM_ACTIVE_GAMES, false);

    private final AdminAuditService auditService = mock(AdminAuditService.class);

    private final MockMvc mockMvc = MockMvcBuilders
            .standaloneSetup(new AdminAdmissionController(admissionGuard, new AdminAccessGuard(), auditService))
            .setControllerAdvice(new GlobalExceptionHandler())
            .build();

    @AfterEach
    void clearSecurityContext() {
        SecurityContextHolder.clearContext();
    }

    private static void authenticateWithRole(Role role) {
        User user = new User();
        user.setUsername("admission-test-" + role.name().toLowerCase());
        user.setRole(role);
        user.setTwoFactorEnabled(true);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(new UserPrincipal(user), null, null));
    }

    @Test
    void anAdminReadsTheStateAndTurnsTheDrainSwitchOnAndOff() throws Exception {
        authenticateWithRole(Role.ADMIN);

        mockMvc.perform(get(ADMISSION_PATH))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.draining").value(false))
                .andExpect(jsonPath("$.maxActiveGames").value(MAXIMUM_ACTIVE_GAMES));

        mockMvc.perform(put(ADMISSION_PATH).contentType(MediaType.APPLICATION_JSON).content("{\"draining\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.draining").value(true));
        assertThat(admissionGuard.isDraining()).isTrue();
        verify(auditService).record(
                AdminAuditAction.ADMISSION_SET, "ADMISSION", null, "draining on");

        mockMvc.perform(put(ADMISSION_PATH).contentType(MediaType.APPLICATION_JSON).content("{\"draining\":false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.draining").value(false));
        assertThat(admissionGuard.isDraining()).isFalse();
        verify(auditService).record(
                AdminAuditAction.ADMISSION_SET, "ADMISSION", null, "draining off");
    }

    @Test
    void aNormalUserCannotChangeTheDrainSwitch() throws Exception {
        authenticateWithRole(Role.USER);

        mockMvc.perform(put(ADMISSION_PATH).contentType(MediaType.APPLICATION_JSON).content("{\"draining\":true}"))
                .andExpect(status().isForbidden());
        mockMvc.perform(get(ADMISSION_PATH)).andExpect(status().isForbidden());

        assertThat(admissionGuard.isDraining()).isFalse();
        verifyNoInteractions(auditService);
    }

    @Test
    void aRequestWithoutTheDrainingValueIsRejected() throws Exception {
        authenticateWithRole(Role.ADMIN);

        mockMvc.perform(put(ADMISSION_PATH).contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isBadRequest());
        verifyNoInteractions(auditService);
    }
}
