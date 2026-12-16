package org.dariusturcu.backend.service;

import org.dariusturcu.backend.model.usage.AdminUsageDTO;
import org.dariusturcu.backend.model.usage.LlmSpendStatusDTO;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class LlmSpendGuardTest {

    private static final BigDecimal DAILY_LIMIT = new BigDecimal("5.00");
    private static final BigDecimal MONTHLY_LIMIT = new BigDecimal("50.00");

    private final ApiUsageService apiUsageService = mock(ApiUsageService.class);

    @Test
    void pausesWhenTheDailyCostReachesTheDailyLimit() {
        LlmSpendGuard guard = new LlmSpendGuard(apiUsageService, DAILY_LIMIT, MONTHLY_LIMIT);

        LlmSpendStatusDTO status = guard.status(new BigDecimal("5.00"), new BigDecimal("12.00"));

        assertThat(status.paused()).isTrue();
        assertThat(status.dailyLimitReached()).isTrue();
        assertThat(status.monthlyLimitReached()).isFalse();
    }

    @Test
    void pausesWhenTheMonthlyCostReachesTheMonthlyLimit() {
        LlmSpendGuard guard = new LlmSpendGuard(apiUsageService, DAILY_LIMIT, MONTHLY_LIMIT);

        LlmSpendStatusDTO status = guard.status(new BigDecimal("1.00"), new BigDecimal("50.01"));

        assertThat(status.paused()).isTrue();
        assertThat(status.dailyLimitReached()).isFalse();
        assertThat(status.monthlyLimitReached()).isTrue();
    }

    @Test
    void runsWhenBothCostsAreBelowTheirLimits() {
        LlmSpendGuard guard = new LlmSpendGuard(apiUsageService, DAILY_LIMIT, MONTHLY_LIMIT);

        LlmSpendStatusDTO status = guard.status(new BigDecimal("4.99"), new BigDecimal("49.99"));

        assertThat(status.paused()).isFalse();
    }

    @Test
    void treatsZeroLimitsAsNoLimit() {
        LlmSpendGuard guard = new LlmSpendGuard(apiUsageService, BigDecimal.ZERO, BigDecimal.ZERO);

        LlmSpendStatusDTO status = guard.status(new BigDecimal("1000.00"), new BigDecimal("9999.00"));

        assertThat(status.paused()).isFalse();
        assertThat(status.dailyCostLimitUsd()).isNull();
        assertThat(status.monthlyCostLimitUsd()).isNull();
    }

    @Test
    void readsTheCostFromTheUsageViewWhenCheckingThePause() {
        when(apiUsageService.usage()).thenReturn(usageWithCost(new BigDecimal("5.00"), new BigDecimal("1.00")));
        LlmSpendGuard guard = new LlmSpendGuard(apiUsageService, DAILY_LIMIT, MONTHLY_LIMIT);

        assertThat(guard.isLlmSpendPaused()).isTrue();
    }

    @Test
    void attachesTheSpendStatusToTheUsageView() {
        when(apiUsageService.usage()).thenReturn(usageWithCost(new BigDecimal("0.10"), new BigDecimal("0.20")));
        LlmSpendGuard guard = new LlmSpendGuard(apiUsageService, DAILY_LIMIT, MONTHLY_LIMIT);

        AdminUsageDTO usage = guard.usageWithSpendStatus();

        assertThat(usage.llmSpend()).isNotNull();
        assertThat(usage.llmSpend().paused()).isFalse();
        assertThat(usage.llmSpend().dailyCostLimitUsd()).isEqualByComparingTo(DAILY_LIMIT);
    }

    @Test
    void failsStartupOnANegativeDailyLimit() {
        assertThatThrownBy(() -> new LlmSpendGuard(apiUsageService, new BigDecimal("-1"), MONTHLY_LIMIT))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining(LlmSpendGuard.DAILY_LIMIT_PROPERTY);
    }

    @Test
    void failsStartupOnANegativeMonthlyLimit() {
        assertThatThrownBy(() -> new LlmSpendGuard(apiUsageService, DAILY_LIMIT, new BigDecimal("-0.01")))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining(LlmSpendGuard.MONTHLY_LIMIT_PROPERTY);
    }

    private static AdminUsageDTO usageWithCost(BigDecimal costTodayUsd, BigDecimal costMonthUsd) {
        return new AdminUsageDTO(null, null, null, costTodayUsd, costMonthUsd, LocalDate.of(2026, 10, 16));
    }
}
