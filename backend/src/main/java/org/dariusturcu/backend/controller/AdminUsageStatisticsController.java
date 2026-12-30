package org.dariusturcu.backend.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.analytics.UsageDay;
import org.dariusturcu.backend.analytics.UsageStatisticsService;
import org.dariusturcu.backend.security.AdminAccessGuard;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.ZoneId;
import java.util.List;

@RestController
@RequestMapping("/api/admin/usage-statistics")
@RequiredArgsConstructor
@Tag(name = "Admin usage statistics", description = "Admin-only counts of games, sign-ins and playlists for each day")
public class AdminUsageStatisticsController {

    private static final String DEFAULT_ZONE = "UTC";

    private final UsageStatisticsService usageStatisticsService;
    private final AdminAccessGuard adminAccessGuard;

    @Operation(summary = "Counts for each of the last 30 days, oldest first, admin only. The days follow the given time zone")
    @GetMapping
    public ResponseEntity<List<UsageDay>> recentDays(@RequestParam(defaultValue = DEFAULT_ZONE) String zone) {
        adminAccessGuard.requireAdmin();
        // The available IDs are the ones that the database knows too. An offset such as +02:00 means the opposite there.
        if (!ZoneId.getAvailableZoneIds().contains(zone)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unknown time zone");
        }
        return ResponseEntity.ok(usageStatisticsService.recentDays(ZoneId.of(zone)));
    }
}
