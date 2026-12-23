package org.dariusturcu.backend.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.dariusturcu.backend.repository.SongReportRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.Period;
import java.time.ZoneOffset;

/** Removes song reports past their retention period, whatever their status. Song confirmations stay. */
@Service
@RequiredArgsConstructor
@Slf4j
public class SongReportRetentionService {

    static final Period RETENTION_PERIOD = Period.ofYears(2);

    private final SongReportRepository songReportRepository;

    @Transactional
    public int purgeExpiredReports() {
        Instant cutoff = OffsetDateTime.now(ZoneOffset.UTC).minus(RETENTION_PERIOD).toInstant();
        int purged = songReportRepository.deleteCreatedBefore(cutoff);
        if (purged > 0) {
            log.info("Purged {} song reports older than {} years", purged, RETENTION_PERIOD.getYears());
        }
        return purged;
    }
}
