package org.dariusturcu.backend.model.song;

import jakarta.validation.constraints.NotNull;

/**
 * The recheck candidates of one UTC month, as yyyy-MM, or "unknown" for songs without a date.
 * lockedCount counts the songs an active game uses.
 */
public record RecheckMonthDTO(
        @NotNull String month,
        @NotNull Long songCount,
        @NotNull Long lockedCount) {
}
