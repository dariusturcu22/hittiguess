package org.dariusturcu.backend.service;

import org.dariusturcu.backend.repository.AdminAuditLogRepository;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class AdminAuditRetentionServiceTest {

    private static final int RETENTION_YEARS = 2;
    private static final int PURGED_ROWS = 3;

    private final AdminAuditLogRepository adminAuditLogRepository = mock(AdminAuditLogRepository.class);

    @Test
    void deletesRowsCreatedBeforeTheRetentionPeriod() {
        when(adminAuditLogRepository.deleteCreatedBefore(any())).thenReturn(PURGED_ROWS);
        Instant earliestCutoff = OffsetDateTime.now(ZoneOffset.UTC).minusYears(RETENTION_YEARS).toInstant();

        int purged = new AdminAuditRetentionService(adminAuditLogRepository).purgeExpiredEntries();

        Instant latestCutoff = OffsetDateTime.now(ZoneOffset.UTC).minusYears(RETENTION_YEARS).toInstant();
        ArgumentCaptor<Instant> cutoff = ArgumentCaptor.forClass(Instant.class);
        verify(adminAuditLogRepository).deleteCreatedBefore(cutoff.capture());
        assertThat(cutoff.getValue()).isBetween(earliestCutoff, latestCutoff);
        assertThat(purged).isEqualTo(PURGED_ROWS);
    }
}
