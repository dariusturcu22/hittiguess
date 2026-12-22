package org.dariusturcu.backend.model.moderation;

import jakarta.validation.constraints.NotNull;

import java.time.Instant;

public record ContentReportEntryDTO(
        @NotNull
        String message,
        @NotNull
        Instant createdAt) {
}
