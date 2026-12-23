package org.dariusturcu.backend.model.moderation;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** The reason names the notice or report behind the takedown and is kept in the audit log. */
public record TakedownRequest(
        @NotNull
        TakedownTargetType targetType,
        @NotNull
        Long targetId,
        @NotBlank
        @Size(max = TakedownRequest.MAX_REASON_LENGTH)
        String reason) {

    public static final int MAX_REASON_LENGTH = 300;
}
