package org.dariusturcu.backend.service;

import org.dariusturcu.backend.model.usage.AdminUsageDTO;
import org.dariusturcu.backend.model.usage.LlmSpendStatusDTO;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;

/**
 * Compares recorded LLM spend against configured daily and monthly cost ceilings. The paid LLM
 * pipeline stage checks this guard before leasing work and holds when a ceiling is reached, so a
 * run stalls at reconciliation and resumes when the next day or month opens or the ceiling rises.
 * A ceiling of zero means no limit; a negative ceiling fails startup.
 */
@Service
public class LlmSpendGuard {

    public static final String DAILY_LIMIT_PROPERTY = "usage.llm.daily-cost-limit-usd";
    public static final String MONTHLY_LIMIT_PROPERTY = "usage.llm.monthly-cost-limit-usd";
    private static final BigDecimal NO_LIMIT = BigDecimal.ZERO;

    private final ApiUsageService apiUsageService;
    private final BigDecimal dailyCostLimitUsd;
    private final BigDecimal monthlyCostLimitUsd;

    public LlmSpendGuard(
            ApiUsageService apiUsageService,
            @Value("${" + DAILY_LIMIT_PROPERTY + ":0}") BigDecimal dailyCostLimitUsd,
            @Value("${" + MONTHLY_LIMIT_PROPERTY + ":0}") BigDecimal monthlyCostLimitUsd) {
        requireNonNegative(dailyCostLimitUsd, DAILY_LIMIT_PROPERTY);
        requireNonNegative(monthlyCostLimitUsd, MONTHLY_LIMIT_PROPERTY);
        this.apiUsageService = apiUsageService;
        this.dailyCostLimitUsd = dailyCostLimitUsd;
        this.monthlyCostLimitUsd = monthlyCostLimitUsd;
    }

    /** True when either ceiling is reached, so the paid LLM stage should hold. */
    public boolean isLlmSpendPaused() {
        boolean noCeilingConfigured = dailyCostLimitUsd.compareTo(NO_LIMIT) == 0
                && monthlyCostLimitUsd.compareTo(NO_LIMIT) == 0;
        return !noCeilingConfigured && status().paused();
    }

    public LlmSpendStatusDTO status() {
        AdminUsageDTO usage = apiUsageService.usage();
        return status(usage.estimatedCostTodayUsd(), usage.estimatedCostMonthUsd());
    }

    /** The usage view with the spend status attached, from a single usage read. */
    public AdminUsageDTO usageWithSpendStatus() {
        AdminUsageDTO usage = apiUsageService.usage();
        return usage.withLlmSpend(status(usage.estimatedCostTodayUsd(), usage.estimatedCostMonthUsd()));
    }

    LlmSpendStatusDTO status(BigDecimal costTodayUsd, BigDecimal costMonthUsd) {
        boolean dailyReached = isLimitReached(dailyCostLimitUsd, costTodayUsd);
        boolean monthlyReached = isLimitReached(monthlyCostLimitUsd, costMonthUsd);
        return new LlmSpendStatusDTO(
                dailyReached || monthlyReached,
                dailyReached,
                monthlyReached,
                limitOrNull(dailyCostLimitUsd),
                limitOrNull(monthlyCostLimitUsd));
    }

    private static boolean isLimitReached(BigDecimal limitUsd, BigDecimal costUsd) {
        if (limitUsd.compareTo(NO_LIMIT) == 0) {
            return false;
        }
        return costUsd.compareTo(limitUsd) >= 0;
    }

    private static BigDecimal limitOrNull(BigDecimal limitUsd) {
        return limitUsd.compareTo(NO_LIMIT) == 0 ? null : limitUsd;
    }

    private static void requireNonNegative(BigDecimal limitUsd, String property) {
        if (limitUsd.compareTo(NO_LIMIT) < 0) {
            throw new IllegalStateException(property + " must be zero (no limit) or a positive amount, but was "
                    + limitUsd.toPlainString());
        }
    }
}
