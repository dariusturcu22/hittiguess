package org.dariusturcu.backend.controller;

import org.dariusturcu.backend.analytics.UsageDay;
import org.dariusturcu.backend.analytics.UsageStatisticsService;
import org.dariusturcu.backend.exception.GlobalExceptionHandler;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.security.AdminAccessGuard;
import org.dariusturcu.backend.security.UserPrincipal;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AdminUsageStatisticsControllerTest {

    private static final String STATISTICS_PATH = "/api/admin/usage-statistics";
    private static final String ZONE = "Europe/Bucharest";

    private final UsageStatisticsService statistics = mock(UsageStatisticsService.class);

    private final MockMvc mockMvc = MockMvcBuilders
            .standaloneSetup(new AdminUsageStatisticsController(statistics, new AdminAccessGuard()))
            .setControllerAdvice(new GlobalExceptionHandler())
            .build();

    @AfterEach
    void clearSecurityContext() {
        SecurityContextHolder.clearContext();
    }

    private static void authenticateWithRole(Role role) {
        User user = new User();
        user.setUsername("usage-test-" + role.name().toLowerCase());
        user.setRole(role);
        user.setTwoFactorEnabled(true);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(new UserPrincipal(user), null, null));
    }

    @Test
    void anAdminGetsTheDaysOfTheirTimeZone() throws Exception {
        authenticateWithRole(Role.ADMIN);
        when(statistics.recentDays(ZoneId.of(ZONE)))
                .thenReturn(List.of(new UsageDay(LocalDate.of(2026, 12, 31), 3, 2, 8, 1, 4)));

        mockMvc.perform(get(STATISTICS_PATH).param("zone", ZONE))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].gamesFinished").value(2))
                .andExpect(jsonPath("$[0].signIns").value(8));
    }

    @Test
    void anUnknownTimeZoneIsRefused() throws Exception {
        authenticateWithRole(Role.ADMIN);

        mockMvc.perform(get(STATISTICS_PATH).param("zone", "+02:00")).andExpect(status().isBadRequest());

        verifyNoInteractions(statistics);
    }

    @Test
    void aNormalUserIsForbidden() throws Exception {
        authenticateWithRole(Role.USER);

        mockMvc.perform(get(STATISTICS_PATH)).andExpect(status().isForbidden());

        verifyNoInteractions(statistics);
    }
}
