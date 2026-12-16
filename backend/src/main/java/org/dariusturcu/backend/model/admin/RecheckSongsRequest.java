package org.dariusturcu.backend.model.admin;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;

/**
 * Selects the whole catalog with all, or the songs of the given months plus the given song IDs.
 * Excluded song IDs are removed from either selection.
 */
public record RecheckSongsRequest(
        @Size(max = 1000, message = "At most 1000 song IDs can be rechecked at once")
        List<@NotNull Long> songIds,
        Boolean all,
        @Size(max = 1200, message = "At most 1200 months can be rechecked at once")
        List<@NotNull @Pattern(regexp = "\\d{4}-\\d{2}|unknown", message = "Months use the yyyy-MM form or unknown") String> months,
        @Size(max = 1000, message = "At most 1000 song IDs can be excluded at once")
        List<@NotNull Long> excludedSongIds) {
}
