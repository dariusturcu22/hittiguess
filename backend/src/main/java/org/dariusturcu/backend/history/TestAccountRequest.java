package org.dariusturcu.backend.history;

import jakarta.validation.constraints.NotBlank;

public record TestAccountRequest(@NotBlank String username) {
}
