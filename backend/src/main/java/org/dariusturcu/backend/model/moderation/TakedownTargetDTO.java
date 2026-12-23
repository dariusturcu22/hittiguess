package org.dariusturcu.backend.model.moderation;

import jakarta.validation.constraints.NotNull;

/** What a takedown would remove, shown to the admin before it happens. */
public record TakedownTargetDTO(
        @NotNull
        TakedownTargetType targetType,
        @NotNull
        Long targetId,
        @NotNull
        String label,
        // The playlist owner; null for the other targets.
        String ownerUsername) {
}
