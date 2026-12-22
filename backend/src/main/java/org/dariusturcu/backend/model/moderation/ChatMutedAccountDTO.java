package org.dariusturcu.backend.model.moderation;

import jakarta.validation.constraints.NotNull;

public record ChatMutedAccountDTO(
        @NotNull
        Long userId,
        @NotNull
        String username,
        @NotNull
        boolean guest) {
}
