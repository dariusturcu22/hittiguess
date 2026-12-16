package org.dariusturcu.backend.controller;

import org.dariusturcu.backend.exception.GlobalExceptionHandler;
import org.dariusturcu.backend.model.admin.AdminAuditAction;
import org.dariusturcu.backend.model.admin.AdminAuditLogDTO;
import org.dariusturcu.backend.model.admin.AdminAuditLogPageDTO;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.security.AdminAccessGuard;
import org.dariusturcu.backend.security.UserPrincipal;
import org.dariusturcu.backend.service.AdminAuditService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.time.Instant;
import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AdminAuditControllerTest {

    private static final String AUDIT_PATH = "/api/admin/audit";

    private final AdminAuditService auditService = mock(AdminAuditService.class);
    private final MockMvc mockMvc = MockMvcBuilders
            .standaloneSetup(new AdminAuditController(auditService, new AdminAccessGuard()))
            .setControllerAdvice(new GlobalExceptionHandler())
            .build();

    @AfterEach
    void clearAuthentication() {
        SecurityContextHolder.clearContext();
    }

    private void authenticate(Role role, boolean twoFactorEnabled) {
        User user = new User();
        user.setId(1L);
        user.setUsername("audit-test-" + role.name().toLowerCase());
        user.setRole(role);
        user.setTwoFactorEnabled(twoFactorEnabled);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(new UserPrincipal(user), null, null));
    }

    @Test
    void returnsTheAuditLogForAnAdminWithTwoFactor() throws Exception {
        authenticate(Role.ADMIN, true);
        AdminAuditLogDTO entry = new AdminAuditLogDTO(
                5L, 1L, "admin", AdminAuditAction.SONG_MERGE, "SONG", "7", "merged 9 into 7", Instant.now());
        when(auditService.list(any(), any()))
                .thenReturn(new AdminAuditLogPageDTO(List.of(entry), 0, 50, 1L, 1));

        mockMvc.perform(get(AUDIT_PATH))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].action").value("SONG_MERGE"))
                .andExpect(jsonPath("$.items[0].actorUsername").value("admin"))
                .andExpect(jsonPath("$.totalElements").value(1));

        verify(auditService).list(null, null);
    }

    @Test
    void rejectsANormalUser() throws Exception {
        authenticate(Role.USER, false);

        mockMvc.perform(get(AUDIT_PATH))
                .andExpect(status().isForbidden());
        verifyNoInteractions(auditService);
    }

    @Test
    void rejectsAnAdminWithoutTwoFactor() throws Exception {
        authenticate(Role.ADMIN, false);

        mockMvc.perform(get(AUDIT_PATH))
                .andExpect(status().isForbidden());
        verifyNoInteractions(auditService);
    }

    @Test
    void rejectsUnauthenticatedCalls() throws Exception {
        mockMvc.perform(get(AUDIT_PATH))
                .andExpect(status().isUnauthorized());
        verifyNoInteractions(auditService);
    }
}
