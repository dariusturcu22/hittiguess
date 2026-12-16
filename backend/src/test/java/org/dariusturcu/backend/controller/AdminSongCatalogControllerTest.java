package org.dariusturcu.backend.controller;

import org.dariusturcu.backend.exception.GlobalExceptionHandler;
import org.dariusturcu.backend.model.song.AdminSongDetailDTO;
import org.dariusturcu.backend.model.song.CatalogAddedByKind;
import org.dariusturcu.backend.model.song.CatalogPipeline;
import org.dariusturcu.backend.model.song.CatalogSongStatus;
import org.dariusturcu.backend.model.song.RecheckCandidateDTO;
import org.dariusturcu.backend.model.song.RecheckMonthDTO;
import org.dariusturcu.backend.model.song.VerificationStatus;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.AdminSongCatalogRepository;
import org.dariusturcu.backend.repository.PendingImportRepository;
import org.dariusturcu.backend.repository.SongReportRepository;
import org.dariusturcu.backend.repository.SongRepository;
import org.dariusturcu.backend.security.AdminAccessGuard;
import org.dariusturcu.backend.security.UserPrincipal;
import org.dariusturcu.backend.service.AdminSongCatalogService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.time.Instant;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Runs the catalog endpoints through a standalone MockMvc with the real admin guard, the real
 * request validation in the service, and the real exception handler, over a mocked repository.
 */
class AdminSongCatalogControllerTest {

    private static final String CATALOG_PATH = "/api/admin/songs";
    private static final String DETAIL_PATH = "/api/admin/songs/{songId}";
    private static final String RECHECK_CANDIDATES_PATH = "/api/admin/songs/recheck-candidates";
    private static final String RECHECK_MONTHS_PATH = "/api/admin/songs/recheck-candidates/months";
    private static final String MONTH = "2026-10";
    private static final long SONG_ID = 12;
    private static final String YOUTUBE_ID = "dQw4w9WgXcQ";

    private final AdminSongCatalogRepository catalogRepository = mock(AdminSongCatalogRepository.class);
    private final AdminSongCatalogService catalogService = spy(new AdminSongCatalogService(catalogRepository,
            mock(SongRepository.class), mock(PendingImportRepository.class), mock(SongReportRepository.class), mock(org.dariusturcu.backend.pipeline.AdminSongPipelineService.class)));

    private final MockMvc mockMvc = MockMvcBuilders
            .standaloneSetup(new AdminSongCatalogController(catalogService, new AdminAccessGuard()))
            .setControllerAdvice(new GlobalExceptionHandler())
            .build();

    @AfterEach
    void clearSecurityContext() {
        SecurityContextHolder.clearContext();
    }

    private static void authenticateWithRole(Role role) {
        User user = new User();
        user.setUsername("catalog-test-" + role.name().toLowerCase());
        user.setRole(role);
        user.setTwoFactorEnabled(true);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(new UserPrincipal(user), null, null));
    }

    private static Map<CatalogSongStatus, Long> oneVerifiedSong() {
        Map<CatalogSongStatus, Long> counts = new EnumMap<>(CatalogSongStatus.class);
        for (CatalogSongStatus catalogStatus : CatalogSongStatus.values()) {
            counts.put(catalogStatus, 0L);
        }
        counts.put(CatalogSongStatus.VERIFIED, 1L);
        return counts;
    }

    @Test
    void anAdminGetsTheCatalogPage() throws Exception {
        authenticateWithRole(Role.ADMIN);
        when(catalogRepository.countByStatus(isNull())).thenReturn(oneVerifiedSong());
        when(catalogRepository.findPage(isNull(), isNull(), eq(false), anyInt(), anyLong())).thenReturn(List.of());

        mockMvc.perform(get(CATALOG_PATH))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.page").value(AdminSongCatalogService.FIRST_PAGE))
                .andExpect(jsonPath("$.size").value(AdminSongCatalogService.DEFAULT_PAGE_SIZE))
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.counts.all").value(1))
                .andExpect(jsonPath("$.counts.verified").value(1));
    }

    @Test
    void anAdminGetsASongDetail() throws Exception {
        authenticateWithRole(Role.ADMIN);
        AdminSongDetailDTO detail = new AdminSongDetailDTO(SONG_ID, YOUTUBE_ID, "Zi-mi", List.of("Loredana"), 2019,
                CatalogSongStatus.NEEDS_REVIEW, CatalogPipeline.FAST, Instant.parse("2026-10-15T09:14:00Z"), "mara.k",
                CatalogAddedByKind.USER, VerificationStatus.NEEDS_REVIEW, "medium", null, 2L, List.of());
        doReturn(detail).when(catalogService).detail(SONG_ID);

        mockMvc.perform(get(DETAIL_PATH, SONG_ID))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.songId").value(SONG_ID))
                .andExpect(jsonPath("$.status").value(CatalogSongStatus.NEEDS_REVIEW.name()))
                .andExpect(jsonPath("$.pipeline").value(CatalogPipeline.FAST.name()))
                .andExpect(jsonPath("$.sourceFindings").doesNotExist())
                .andExpect(jsonPath("$.reviewReason").doesNotExist())
                .andExpect(jsonPath("$.openReportCount").value(2));
    }

    @Test
    void anAdminGetsOnePageOfAMonthsRecheckCandidates() throws Exception {
        authenticateWithRole(Role.ADMIN);
        when(catalogRepository.countRecheckCandidates(MONTH)).thenReturn(3L);
        when(catalogRepository.findRecheckCandidates(MONTH, 2, 0L)).thenReturn(List.of(recheckCandidate(), recheckCandidate()));
        when(catalogRepository.findRecheckCandidates(MONTH, 2, 2L)).thenReturn(List.of(recheckCandidate()));

        mockMvc.perform(get(RECHECK_CANDIDATES_PATH).param("month", MONTH).param("size", "2"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].songId").value(SONG_ID))
                .andExpect(jsonPath("$.items[0].artists[0]").value("Loredana"))
                .andExpect(jsonPath("$.items[0].verificationStatus").value(VerificationStatus.NEEDS_REVIEW.name()))
                .andExpect(jsonPath("$.items[0].inActiveGame").value(true))
                .andExpect(jsonPath("$.page").value(0))
                .andExpect(jsonPath("$.size").value(2))
                .andExpect(jsonPath("$.totalElements").value(3))
                .andExpect(jsonPath("$.hasMore").value(true));
        mockMvc.perform(get(RECHECK_CANDIDATES_PATH).param("month", MONTH).param("size", "2").param("page", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.hasMore").value(false));
    }

    @Test
    void anOutOfRangeRecheckPageIsRejected() throws Exception {
        authenticateWithRole(Role.ADMIN);

        mockMvc.perform(get(RECHECK_CANDIDATES_PATH).param("month", MONTH).param("page", "-1"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(get(RECHECK_CANDIDATES_PATH).param("month", MONTH)
                        .param("size", String.valueOf(AdminSongCatalogService.MAXIMUM_RECHECK_PAGE_SIZE + 1)))
                .andExpect(status().isBadRequest());
    }

    @Test
    void anAdminGetsTheRecheckMonths() throws Exception {
        authenticateWithRole(Role.ADMIN);
        when(catalogRepository.findRecheckMonths()).thenReturn(List.of(new RecheckMonthDTO(MONTH, 3L, 1L)));

        mockMvc.perform(get(RECHECK_MONTHS_PATH))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].month").value(MONTH))
                .andExpect(jsonPath("$[0].songCount").value(3))
                .andExpect(jsonPath("$[0].lockedCount").value(1));
    }

    @Test
    void aNormalUserIsForbiddenFromTheRecheckCandidates() throws Exception {
        authenticateWithRole(Role.USER);

        mockMvc.perform(get(RECHECK_CANDIDATES_PATH).param("month", MONTH)).andExpect(status().isForbidden());
        mockMvc.perform(get(RECHECK_MONTHS_PATH)).andExpect(status().isForbidden());

        verifyNoInteractions(catalogRepository);
    }

    private static RecheckCandidateDTO recheckCandidate() {
        return new RecheckCandidateDTO(SONG_ID, "Zi-mi", List.of("Loredana"), 2019, VerificationStatus.NEEDS_REVIEW,
                true, Instant.parse("2026-10-15T09:14:00Z"));
    }

    @Test
    void aNormalUserIsForbiddenFromBothEndpoints() throws Exception {
        authenticateWithRole(Role.USER);

        mockMvc.perform(get(CATALOG_PATH)).andExpect(status().isForbidden());
        mockMvc.perform(get(DETAIL_PATH, SONG_ID)).andExpect(status().isForbidden());

        verify(catalogRepository, never()).countByStatus(any());
        verify(catalogService, never()).detail(any());
    }

    @Test
    void aTwoCharacterQueryIsABadRequestWithTheStandardErrorBody() throws Exception {
        authenticateWithRole(Role.ADMIN);

        mockMvc.perform(get(CATALOG_PATH).param("query", " ab "))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(HttpStatus.BAD_REQUEST.value()))
                .andExpect(jsonPath("$.message").exists());

        verify(catalogRepository, never()).countByStatus(any());
    }

    @Test
    void anOversizePageIsABadRequest() throws Exception {
        authenticateWithRole(Role.ADMIN);

        mockMvc.perform(get(CATALOG_PATH).param("size", String.valueOf(AdminSongCatalogService.MAXIMUM_PAGE_SIZE + 1)))
                .andExpect(status().isBadRequest());
        mockMvc.perform(get(CATALOG_PATH).param("size", String.valueOf(AdminSongCatalogService.MINIMUM_PAGE_SIZE - 1)))
                .andExpect(status().isBadRequest());
    }

    @Test
    void aNegativePageIsABadRequest() throws Exception {
        authenticateWithRole(Role.ADMIN);

        mockMvc.perform(get(CATALOG_PATH).param("page", String.valueOf(AdminSongCatalogService.FIRST_PAGE - 1)))
                .andExpect(status().isBadRequest());
    }
}
