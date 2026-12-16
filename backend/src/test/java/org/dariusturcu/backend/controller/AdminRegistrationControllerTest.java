package org.dariusturcu.backend.controller;

import org.dariusturcu.backend.exception.GlobalExceptionHandler;
import org.dariusturcu.backend.model.admin.AdminAuditAction;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.security.AdminAccessGuard;
import org.dariusturcu.backend.security.UserPrincipal;
import org.dariusturcu.backend.service.AdminAuditService;
import org.dariusturcu.backend.service.RegistrationGate;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AdminRegistrationControllerTest {

    private static final String REGISTRATION_PATH = "/api/admin/registration";

    private final RegistrationGate registrationGate = new RegistrationGate(false);
    private final AdminAuditService auditService = mock(AdminAuditService.class);

    private final MockMvc mockMvc = MockMvcBuilders
            .standaloneSetup(new AdminRegistrationController(registrationGate, new AdminAccessGuard(), auditService))
            .setControllerAdvice(new GlobalExceptionHandler())
            .build();

    @AfterEach
    void clearSecurityContext() {
        SecurityContextHolder.clearContext();
    }

    private static void authenticateWithRole(Role role) {
        User user = new User();
        user.setUsername("registration-test-" + role.name().toLowerCase());
        user.setRole(role);
        user.setTwoFactorEnabled(true);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(new UserPrincipal(user), null, null));
    }

    @Test
    void anAdminTurnsTheWaitlistOnAndOffAndItIsAudited() throws Exception {
        authenticateWithRole(Role.ADMIN);

        mockMvc.perform(get(REGISTRATION_PATH))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.waitlistEnabled").value(false));

        mockMvc.perform(put(REGISTRATION_PATH)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"waitlistEnabled\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.waitlistEnabled").value(true));

        assertThat(registrationGate.isWaitlistEnabled()).isTrue();
        verify(auditService).record(eq(AdminAuditAction.REGISTRATION_WAITLIST_SET), eq("REGISTRATION"), isNull(),
                eq("waitlist on"));
    }

    @Test
    void aNormalUserCannotToggleTheWaitlist() throws Exception {
        authenticateWithRole(Role.USER);

        mockMvc.perform(put(REGISTRATION_PATH)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"waitlistEnabled\":true}"))
                .andExpect(status().isForbidden());

        assertThat(registrationGate.isWaitlistEnabled()).isFalse();
        verifyNoInteractions(auditService);
    }
}
