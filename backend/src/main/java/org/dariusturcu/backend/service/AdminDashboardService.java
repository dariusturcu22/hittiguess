package org.dariusturcu.backend.service;

import org.dariusturcu.backend.pipeline.AdminPipelineService;
import org.dariusturcu.backend.model.admin.AdminDashboardDTO;
import org.dariusturcu.backend.model.admin.DashboardQueueDTO;
import org.dariusturcu.backend.model.admin.DashboardSongCountsDTO;
import org.dariusturcu.backend.model.song.AdminCatalogCountsDTO;
import org.dariusturcu.backend.repository.AdminSongCatalogRepository;
import org.springframework.stereotype.Service;

/**
 * Assembles the admin dashboard from the catalog counts, the queue totals, and the usage view.
 */
@Service
public class AdminDashboardService {

    private final AdminSongCatalogService adminSongCatalogService;
    private final AdminSongCatalogRepository catalogRepository;
    private final LlmSpendGuard llmSpendGuard;
    private final AdminPipelineService pipeline;

    public AdminDashboardService(AdminSongCatalogService adminSongCatalogService,
            AdminSongCatalogRepository catalogRepository, LlmSpendGuard llmSpendGuard, AdminPipelineService pipeline) {
        this.adminSongCatalogService = adminSongCatalogService;
        this.catalogRepository = catalogRepository;
        this.llmSpendGuard = llmSpendGuard;
        this.pipeline = pipeline;
    }

    public AdminDashboardDTO dashboard() {
        AdminCatalogCountsDTO catalogCounts = adminSongCatalogService.catalogCounts();
        AdminSongCatalogRepository.QueueCounts queueCounts = catalogRepository.countQueue();
        return new AdminDashboardDTO(
                new DashboardSongCountsDTO(
                        catalogCounts.verified(),
                        catalogCounts.needsReview(),
                        catalogCounts.inQueue(),
                        catalogCounts.processing(),
                        catalogCounts.error(),
                        catalogCounts.all()),
                new DashboardQueueDTO(queueCounts.waiting(), queueCounts.inProgress()),
                llmSpendGuard.usageWithSpendStatus(), pipeline.queues());
    }
}
