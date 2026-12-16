package org.dariusturcu.backend.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.model.admin.AdminAuditAction;
import org.dariusturcu.backend.model.song.AdminCatalogSeedingRequest;
import org.dariusturcu.backend.model.song.EnqueueResultDTO;
import org.dariusturcu.backend.security.AdminAccessGuard;
import org.dariusturcu.backend.service.AdminAuditService;
import org.dariusturcu.backend.service.CatalogSeedingService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/catalog-seeding")
@RequiredArgsConstructor
@Tag(name = "Admin catalog seeding", description = "Admin-only bulk enqueue for growing the song catalog")
public class AdminCatalogSeedingController {

    private final CatalogSeedingService catalogSeedingService;
    private final AdminAccessGuard adminAccessGuard;
    private final AdminAuditService auditService;

    @Operation(summary = "Bulk-enqueue a YouTube playlist link and/or video IDs into the stage pipeline, "
            + "admin only; already-known songs are skipped")
    @PostMapping("/enqueue")
    public ResponseEntity<EnqueueResultDTO> enqueue(@Valid @RequestBody AdminCatalogSeedingRequest request) {
        adminAccessGuard.requireAdmin();
        EnqueueResultDTO result = catalogSeedingService.enqueue(request);
        auditService.record(AdminAuditAction.CATALOG_SEEDING_ENQUEUE);
        return ResponseEntity.ok(result);
    }

}
