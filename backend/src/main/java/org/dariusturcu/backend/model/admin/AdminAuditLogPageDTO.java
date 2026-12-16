package org.dariusturcu.backend.model.admin;

import jakarta.validation.constraints.NotNull;

import java.util.List;

public record AdminAuditLogPageDTO(
        @NotNull List<AdminAuditLogDTO> items,
        @NotNull Integer page,
        @NotNull Integer size,
        @NotNull Long totalElements,
        @NotNull Integer totalPages) {
}
