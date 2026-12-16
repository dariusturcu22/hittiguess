package org.dariusturcu.backend.model.admin;

import jakarta.validation.constraints.NotNull;

import java.time.Instant;

public record AdminAuditLogDTO(
        @NotNull Long id,
        Long actorUserId,
        @NotNull String actorUsername,
        @NotNull AdminAuditAction action,
        String targetType,
        String targetId,
        String detail,
        @NotNull Instant createdAt) {
}
