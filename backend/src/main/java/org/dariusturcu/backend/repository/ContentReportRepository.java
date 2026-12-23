package org.dariusturcu.backend.repository;

import org.dariusturcu.backend.model.moderation.ContentReport;
import org.dariusturcu.backend.model.moderation.ContentReportStatus;
import org.dariusturcu.backend.model.moderation.ContentReportTargetType;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface ContentReportRepository extends JpaRepository<ContentReport, Long> {

    boolean existsByReporterIdAndTargetTypeAndTargetIdAndStatus(
            Long reporterId, ContentReportTargetType targetType, Long targetId, ContentReportStatus status);

    List<ContentReport> findByStatusOrderByCreatedAtAscIdAsc(ContentReportStatus status);

    List<ContentReport> findByTargetTypeAndTargetIdAndStatus(
            ContentReportTargetType targetType, Long targetId, ContentReportStatus status);

    List<ContentReport> findByReporterIdOrderByCreatedAtAsc(Long reporterId);
}
