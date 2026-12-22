package org.dariusturcu.backend.repository;

import org.dariusturcu.backend.model.moderation.ContentReport;
import org.dariusturcu.backend.model.moderation.ContentReportStatus;
import org.dariusturcu.backend.model.moderation.ContentReportTargetType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;

public interface ContentReportRepository extends JpaRepository<ContentReport, Long> {

    boolean existsByReporterIdAndTargetTypeAndTargetIdAndStatus(
            Long reporterId, ContentReportTargetType targetType, Long targetId, ContentReportStatus status);

    List<ContentReport> findByStatusOrderByCreatedAtAscIdAsc(ContentReportStatus status);

    boolean existsByReporterIdAndTargetTypeAndTargetIdAndStatusAndResolvedAtAfter(
            Long reporterId, ContentReportTargetType targetType, Long targetId, ContentReportStatus status,
            Instant resolvedAfter);

    long countByReporterIdAndCreatedAtAfter(Long reporterId, Instant createdAfter);

    // Ordered by each target's oldest report, so the one closest to the review deadline leads.
    @Query(value = """
            select report.targetType as targetType, report.targetId as targetId
            from ContentReport report
            where report.status = :status
            group by report.targetType, report.targetId
            order by min(report.createdAt), min(report.id)
            """,
            countQuery = """
            select count(distinct concat(cast(report.targetType as string), ':', cast(report.targetId as string)))
            from ContentReport report
            where report.status = :status
            """)
    Page<ReportedTarget> findReportedTargets(@Param("status") ContentReportStatus status, Pageable pageable);

    List<ContentReport> findByTargetTypeAndTargetIdAndStatusOrderByCreatedAtAscIdAsc(
            ContentReportTargetType targetType, Long targetId, ContentReportStatus status);

    List<ContentReport> findByTargetTypeAndTargetIdAndStatus(
            ContentReportTargetType targetType, Long targetId, ContentReportStatus status);

    List<ContentReport> findByReporterIdOrderByCreatedAtAsc(Long reporterId);

    // A report closed by the previous release has no close time, so its creation time stands in.
    @Modifying
    @Query("""
            delete from ContentReport report
            where report.status <> :openStatus and coalesce(report.resolvedAt, report.createdAt) < :cutoff
            """)
    int deleteClosedBefore(@Param("openStatus") ContentReportStatus openStatus, @Param("cutoff") Instant cutoff);
}
