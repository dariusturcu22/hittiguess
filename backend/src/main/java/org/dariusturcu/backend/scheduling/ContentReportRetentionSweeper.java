package org.dariusturcu.backend.scheduling;

import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.service.ContentReportRetentionService;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@RequiredArgsConstructor
public class ContentReportRetentionSweeper {

    private static final long SWEEP_INTERVAL_MILLIS = 86_400_000;

    private final ContentReportRetentionService contentReportRetentionService;

    @Scheduled(fixedRate = SWEEP_INTERVAL_MILLIS)
    public void sweep() {
        contentReportRetentionService.purgeClosedReports();
    }
}
