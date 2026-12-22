package org.dariusturcu.backend.model.song;

import org.dariusturcu.backend.model.session.SongSkipReason;

import java.time.Instant;

public record ReportSummaryDTO(
        Long reportId,
        Long reporterId,
        SongSkipReason reason,
        String message,
        Integer suggestedCorrectYear,
        String sources,
        Instant createdAt) {
}
