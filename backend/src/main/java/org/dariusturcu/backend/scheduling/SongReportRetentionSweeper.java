package org.dariusturcu.backend.scheduling;

import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.service.SongReportRetentionService;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@RequiredArgsConstructor
public class SongReportRetentionSweeper {

    private static final long SWEEP_INTERVAL_MILLIS = 86_400_000;

    private final SongReportRetentionService songReportRetentionService;

    @Scheduled(fixedRate = SWEEP_INTERVAL_MILLIS)
    public void sweep() {
        songReportRetentionService.purgeExpiredReports();
    }
}
