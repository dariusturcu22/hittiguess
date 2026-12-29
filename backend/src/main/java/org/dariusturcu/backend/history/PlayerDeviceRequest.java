package org.dariusturcu.backend.history;

import jakarta.validation.constraints.NotNull;

import java.util.UUID;

public record PlayerDeviceRequest(@NotNull UUID deviceId) {
}
