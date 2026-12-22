package org.dariusturcu.backend.model.auth;

import jakarta.validation.constraints.NotBlank;

public record SuspendedSignInRequest(
        @NotBlank
        String email,
        @NotBlank
        String password) {
}
