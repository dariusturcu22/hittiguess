package org.dariusturcu.backend.model.moderation;

import jakarta.validation.constraints.NotNull;

import java.time.Instant;

public record SuspendedAccountDTO(
        @NotNull
        Long userId,
        @NotNull
        String username,
        @NotNull
        boolean guest,
        @NotNull
        Instant suspendedAt) {
}
