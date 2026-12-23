package org.dariusturcu.backend.model.auth;

import jakarta.validation.constraints.NotBlank;

public record AccountDataRequest(
        @NotBlank
        String accountDataToken) {
}
