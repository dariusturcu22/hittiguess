package org.dariusturcu.backend.model.user;

import org.dariusturcu.backend.model.moderation.ContentReportStatus;
import org.dariusturcu.backend.model.moderation.ContentReportTargetType;

import java.time.Instant;

public record ContentReportExportDTO(
        Long id,
        ContentReportTargetType targetType,
        Long targetId,
        String message,
        ContentReportStatus status,
        Instant createdAt
) {
}
