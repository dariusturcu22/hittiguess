package org.dariusturcu.backend.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.dariusturcu.backend.repository.AdminAuditLogRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.Period;
import java.time.ZoneOffset;

/** Removes administrator action records past their retention period. Takedowns stay enforced without them. */
@Service
@RequiredArgsConstructor
@Slf4j
public class AdminAuditRetentionService {

    static final Period RETENTION_PERIOD = Period.ofYears(2);

    private final AdminAuditLogRepository adminAuditLogRepository;

    @Transactional
    public int purgeExpiredEntries() {
        Instant cutoff = OffsetDateTime.now(ZoneOffset.UTC).minus(RETENTION_PERIOD).toInstant();
        int purged = adminAuditLogRepository.deleteCreatedBefore(cutoff);
        if (purged > 0) {
            log.info("Purged {} administrator action records older than {} years", purged, RETENTION_PERIOD.getYears());
        }
        return purged;
    }
}
