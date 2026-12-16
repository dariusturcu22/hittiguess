package org.dariusturcu.backend.controller;

import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.exception.GlobalExceptionHandler;
import org.dariusturcu.backend.model.admin.AdminAuditAction;
import org.dariusturcu.backend.model.admin.PipelineControlResultDTO;
import org.dariusturcu.backend.model.admin.PipelineRunDTO;
import org.dariusturcu.backend.model.admin.ProposalBatchRequest;
import org.dariusturcu.backend.model.admin.ProposalBatchResultDTO;
import org.dariusturcu.backend.model.admin.RecheckSongsRequest;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.pipeline.AdminSongPipelineService;
import org.dariusturcu.backend.pipeline.PipelineLane;
import org.dariusturcu.backend.pipeline.PipelineRunStatus;
import org.dariusturcu.backend.security.AdminAccessGuard;
import org.dariusturcu.backend.security.UserPrincipal;
import org.dariusturcu.backend.service.AdminAuditService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AdminSongPipelineControllerTest {
    private static final String RECHECK_PATH = "/api/admin/songs/recheck";
    private static final String DISMISS_PROPOSAL_PATH = "/api/admin/songs/{id}/proposal";
    private static final long SONG_ID = 42;
    private static final String YOUTUBE_ID = "dQw4w9WgXcQ";
    private static final String UPDATE_YEAR_BODY = "{\"releaseYear\": 2001}";
    private static final String ACCEPT_PROPOSALS_PATH = "/api/admin/songs/proposals/accept";
    private static final String DISMISS_PROPOSALS_PATH = "/api/admin/songs/proposals/dismiss";
    private static final String PROPOSAL_BATCH_BODY = "{\"songIds\": [1, 2]}";

    private final AdminSongPipelineService songs = mock(AdminSongPipelineService.class);
    private final AdminAuditService auditService = mock(AdminAuditService.class);
    private final MockMvc mockMvc = MockMvcBuilders
            .standaloneSetup(new AdminSongPipelineController(songs, new AdminAccessGuard(), auditService))
            .setControllerAdvice(new GlobalExceptionHandler())
            .build();

    @AfterEach
    void clearAuthentication() {
        SecurityContextHolder.clearContext();
    }

    private void authenticate(Role role) {
        User user = new User();
        user.setId(1L);
        user.setUsername("caller");
        user.setRole(role);
        user.setTwoFactorEnabled(true);
        UserPrincipal principal = new UserPrincipal(user);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities()));
    }

    @Test
    void recheckEndpointRejectsUnauthenticatedCalls() throws Exception {
        mockMvc.perform(post(RECHECK_PATH)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"all\": true}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void recheckEndpointRejectsNonAdminCalls() throws Exception {
        authenticate(Role.USER);
        mockMvc.perform(post(RECHECK_PATH)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"all\": true}"))
                .andExpect(status().isForbidden());
    }

    @Test
    void recheckEndpointAcceptsMonthsWithExclusions() throws Exception {
        authenticate(Role.ADMIN);
        when(songs.recheck(any())).thenReturn(new PipelineControlResultDTO(1));

        mockMvc.perform(post(RECHECK_PATH)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"months\": [\"2026-10\", \"unknown\"], \"excludedSongIds\": [4]}"))
                .andExpect(status().isOk());

        verify(songs).recheck(new RecheckSongsRequest(null, null, List.of("2026-10", "unknown"), List.of(4L)));
    }

    @Test
    void recheckEndpointRejectsAMalformedMonth() throws Exception {
        authenticate(Role.ADMIN);

        mockMvc.perform(post(RECHECK_PATH)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"months\": [\"October\"]}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void recheckEndpointQueuesSongsForAdmin() throws Exception {
        authenticate(Role.ADMIN);
        when(songs.recheck(any())).thenReturn(new PipelineControlResultDTO(5));

        mockMvc.perform(post(RECHECK_PATH)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"songIds\": [1, 2, 3]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.affected").value(5));

        verify(songs).recheck(new RecheckSongsRequest(List.of(1L, 2L, 3L), null, null, null));
        verify(auditService).record(AdminAuditAction.SONG_RECHECK);
    }

    @Test
    void deleteSongWritesAnAuditEntryForAdmin() throws Exception {
        authenticate(Role.ADMIN);
        when(songs.delete(SONG_ID)).thenReturn(new PipelineControlResultDTO(1));

        mockMvc.perform(delete("/api/admin/songs/{id}", SONG_ID))
                .andExpect(status().isOk());

        verify(songs).delete(SONG_ID);
        verify(auditService).record(AdminAuditAction.SONG_DELETE,
                "SONG", String.valueOf(SONG_ID));
    }

    @Test
    void mergeSongsWritesAnAuditEntryForAdmin() throws Exception {
        authenticate(Role.ADMIN);
        long keepId = 7L;
        long dropId = 9L;
        when(songs.merge(keepId, dropId)).thenReturn(new PipelineControlResultDTO(1));

        mockMvc.perform(post("/api/admin/songs/{keepId}/merge/{dropId}", keepId, dropId))
                .andExpect(status().isOk());

        verify(songs).merge(keepId, dropId);
        verify(auditService).record(AdminAuditAction.SONG_MERGE,
                "SONG", String.valueOf(keepId), "merged " + dropId + " into " + keepId);
    }

    @Test
    void anActionByANonAdminWritesNoAuditEntry() throws Exception {
        authenticate(Role.USER);

        mockMvc.perform(delete("/api/admin/songs/{id}", SONG_ID))
                .andExpect(status().isForbidden());

        verifyNoInteractions(auditService);
    }

    @Test
    void dismissProposalRejectsNonAdmin() throws Exception {
        authenticate(Role.USER);
        mockMvc.perform(delete(DISMISS_PROPOSAL_PATH, SONG_ID))
                .andExpect(status().isForbidden());
    }

    @Test
    void dismissProposalClearsProposalForAdmin() throws Exception {
        authenticate(Role.ADMIN);
        when(songs.dismissProposal(SONG_ID)).thenReturn(new PipelineControlResultDTO(1));

        mockMvc.perform(delete(DISMISS_PROPOSAL_PATH, SONG_ID))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.affected").value(1));

        verify(songs).dismissProposal(SONG_ID);
        verify(auditService).record(AdminAuditAction.SONG_PROPOSAL_DELETE,
                "SONG", String.valueOf(SONG_ID));
    }

    @Test
    void acceptProposalsRejectsNonAdmin() throws Exception {
        authenticate(Role.USER);
        mockMvc.perform(post(ACCEPT_PROPOSALS_PATH)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(PROPOSAL_BATCH_BODY))
                .andExpect(status().isForbidden());
    }

    @Test
    void acceptProposalsRejectsUnauthenticatedCalls() throws Exception {
        mockMvc.perform(post(ACCEPT_PROPOSALS_PATH)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(PROPOSAL_BATCH_BODY))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void acceptProposalsReportsSkippedSongsForAdmin() throws Exception {
        authenticate(Role.ADMIN);
        when(songs.acceptProposals(any())).thenReturn(new ProposalBatchResultDTO(1, List.of(2L)));

        mockMvc.perform(post(ACCEPT_PROPOSALS_PATH)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(PROPOSAL_BATCH_BODY))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.affected").value(1))
                .andExpect(jsonPath("$.skippedSongIds[0]").value(2));

        verify(songs).acceptProposals(new ProposalBatchRequest(List.of(1L, 2L)));
        verify(auditService).record(AdminAuditAction.PROPOSALS_ACCEPT);
    }

    @Test
    void dismissProposalsRejectsNonAdmin() throws Exception {
        authenticate(Role.USER);
        mockMvc.perform(post(DISMISS_PROPOSALS_PATH)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(PROPOSAL_BATCH_BODY))
                .andExpect(status().isForbidden());
    }

    @Test
    void dismissProposalsClearsProposalsForAdmin() throws Exception {
        authenticate(Role.ADMIN);
        when(songs.dismissProposals(any())).thenReturn(new ProposalBatchResultDTO(2, List.of()));

        mockMvc.perform(post(DISMISS_PROPOSALS_PATH)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(PROPOSAL_BATCH_BODY))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.affected").value(2));

        verify(songs).dismissProposals(new ProposalBatchRequest(List.of(1L, 2L)));
        verify(auditService).record(AdminAuditAction.PROPOSALS_DISMISS);
    }

    @Test
    void rerunAndUpdateRecordAuditEntriesAndFailedDeleteDoesNot() throws Exception {
        authenticate(Role.ADMIN);
        when(songs.rerun(SONG_ID)).thenReturn(new PipelineRunDTO(
                SONG_ID, YOUTUBE_ID, null, PipelineLane.BACKFILL, PipelineRunStatus.ACTIVE,
                null, null, null, List.of(), null, null, List.of()));
        when(songs.update(any(Long.class), any())).thenReturn(new PipelineControlResultDTO(1));

        mockMvc.perform(post("/api/admin/songs/{id}/rerun", SONG_ID)).andExpect(status().isOk());
        verify(auditService).record(AdminAuditAction.SONG_RERUN, "SONG", String.valueOf(SONG_ID));

        mockMvc.perform(put("/api/admin/songs/{id}", SONG_ID)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(UPDATE_YEAR_BODY))
                .andExpect(status().isOk());
        verify(auditService).record(AdminAuditAction.SONG_UPDATE, "SONG", String.valueOf(SONG_ID));

        reset(auditService);
        when(songs.delete(SONG_ID)).thenThrow(new ConflictException("The song is used by an active game"));
        mockMvc.perform(delete("/api/admin/songs/{id}", SONG_ID)).andExpect(status().isConflict());
        verifyNoInteractions(auditService);
    }
}
