package org.dariusturcu.backend.model.admin;

import jakarta.validation.constraints.NotNull;

public record AdmissionDrainRequest(@NotNull Boolean draining) {
}
