package org.dariusturcu.backend.model.usage;

import java.math.BigDecimal;

/**
 * Whether the paid LLM pipeline stage is paused by a cost ceiling, and which ceilings are set.
 * A null limit means that ceiling is not configured.
 */
public record LlmSpendStatusDTO(
        boolean paused,
        boolean dailyLimitReached,
        boolean monthlyLimitReached,
        BigDecimal dailyCostLimitUsd,
        BigDecimal monthlyCostLimitUsd) {
}
