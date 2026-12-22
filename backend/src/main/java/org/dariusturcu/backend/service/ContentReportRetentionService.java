package org.dariusturcu.backend.service;

import lombok.extern.slf4j.Slf4j;
import org.dariusturcu.backend.model.moderation.ContentReportStatus;
import org.dariusturcu.backend.repository.ContentReportRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.temporal.ChronoUnit;

/** Removes closed content reports past their retention limit. Open reports stay until reviewed. */
@Service
@Slf4j
public class ContentReportRetentionService {

    private final ContentReportRepository contentReportRepository;
    private final int closedReportRetentionDays;

    public ContentReportRetentionService(
            ContentReportRepository contentReportRepository,
            @Value("${retention.content-reports-days:90}") int closedReportRetentionDays
    ) {
        // A dismissed report has to outlive the cooldown it enforces.
        if (closedReportRetentionDays < ContentReportService.DISMISSED_REPORT_COOLDOWN_DAYS) {
            throw new IllegalStateException("retention.content-reports-days (RETENTION_CONTENT_REPORTS_DAYS) must be at least "
                    + ContentReportService.DISMISSED_REPORT_COOLDOWN_DAYS + " but was " + closedReportRetentionDays);
        }
        this.contentReportRepository = contentReportRepository;
        this.closedReportRetentionDays = closedReportRetentionDays;
    }

    @Transactional
    public int purgeClosedReports() {
        Instant cutoff = Instant.now().minus(closedReportRetentionDays, ChronoUnit.DAYS);
        int purged = contentReportRepository.deleteClosedBefore(ContentReportStatus.OPEN, cutoff);
        if (purged > 0) {
            log.info("Purged {} closed content reports older than {} days", purged, closedReportRetentionDays);
        }
        return purged;
    }
}
