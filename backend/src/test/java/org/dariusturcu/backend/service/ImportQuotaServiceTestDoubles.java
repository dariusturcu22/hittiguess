package org.dariusturcu.backend.service;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

final class ImportQuotaServiceTestDoubles {

    private ImportQuotaServiceTestDoubles() {
    }

    static ImportQuotaService allowingEveryLookup() {
        ImportQuotaService importQuotaService = mock(ImportQuotaService.class);
        when(importQuotaService.tryReserveSongLookup(any())).thenReturn(true);
        return importQuotaService;
    }
}
