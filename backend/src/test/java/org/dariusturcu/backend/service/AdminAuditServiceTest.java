package org.dariusturcu.backend.service;

import org.dariusturcu.backend.model.admin.AdminAuditAction;
import org.dariusturcu.backend.model.admin.AdminAuditLog;
import org.dariusturcu.backend.model.admin.AdminAuditLogDTO;
import org.dariusturcu.backend.model.admin.AdminAuditLogPageDTO;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.AdminAuditLogRepository;
import org.dariusturcu.backend.security.UserPrincipal;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AdminAuditServiceTest {

    private static final long ACTOR_USER_ID = 77L;
    private static final String ACTOR_USERNAME = "audit-admin";
    private static final long ENTRY_ID = 10L;
    private static final int DEFAULT_PAGE = 0;
    private static final int CUSTOM_PAGE = 2;
    private static final int CUSTOM_PAGE_SIZE = 25;
    private static final int TOTAL_ELEMENTS = 51;
    private static final int EXPECTED_TOTAL_PAGES = 2;
    private static final String TARGET_TYPE = "SONG";
    private static final String TARGET_ID = "42";
    private static final String DETAIL_TEXT = "merged 9 into 42";

    @Mock
    private AdminAuditLogRepository adminAuditLogRepository;

    private AdminAuditService service;

    @BeforeEach
    void setUp() {
        service = new AdminAuditService(adminAuditLogRepository);
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void listUsesDefaultBoundsAndMapsEntriesNewestFirst() {
        Instant createdAt = Instant.parse("2026-12-16T10:15:30Z");
        AdminAuditLog entry = new AdminAuditLog();
        entry.setId(ENTRY_ID);
        entry.setActorUserId(ACTOR_USER_ID);
        entry.setActorUsername(ACTOR_USERNAME);
        entry.setAction(AdminAuditAction.SONG_MERGE);
        entry.setTargetType(TARGET_TYPE);
        entry.setTargetId(TARGET_ID);
        entry.setDetail(DETAIL_TEXT);
        entry.setCreatedAt(createdAt);

        Pageable expectedPageable = PageRequest.of(DEFAULT_PAGE, AdminAuditService.DEFAULT_PAGE_SIZE);
        Page<AdminAuditLog> page = new PageImpl<>(List.of(entry), expectedPageable, TOTAL_ELEMENTS);
        when(adminAuditLogRepository.findAllByOrderByCreatedAtDescIdDesc(expectedPageable)).thenReturn(page);

        AdminAuditLogPageDTO result = service.list(null, null);

        assertThat(result.page()).isEqualTo(DEFAULT_PAGE);
        assertThat(result.size()).isEqualTo(AdminAuditService.DEFAULT_PAGE_SIZE);
        assertThat(result.totalElements()).isEqualTo(TOTAL_ELEMENTS);
        assertThat(result.totalPages()).isEqualTo(EXPECTED_TOTAL_PAGES);
        assertThat(result.items()).containsExactly(new AdminAuditLogDTO(
                ENTRY_ID,
                ACTOR_USER_ID,
                ACTOR_USERNAME,
                AdminAuditAction.SONG_MERGE,
                TARGET_TYPE,
                TARGET_ID,
                DETAIL_TEXT,
                createdAt));
    }

    @Test
    void listAcceptsExplicitBoundsWithinLimitAndRejectsInvalidBounds() {
        Pageable maxPageable = PageRequest.of(CUSTOM_PAGE, AdminAuditService.MAXIMUM_PAGE_SIZE);
        when(adminAuditLogRepository.findAllByOrderByCreatedAtDescIdDesc(maxPageable))
                .thenReturn(Page.empty(maxPageable));

        AdminAuditLogPageDTO result = service.list(CUSTOM_PAGE, AdminAuditService.MAXIMUM_PAGE_SIZE);
        assertThat(result.page()).isEqualTo(CUSTOM_PAGE);
        assertThat(result.size()).isEqualTo(AdminAuditService.MAXIMUM_PAGE_SIZE);

        assertThatThrownBy(() -> service.list(-1, CUSTOM_PAGE_SIZE))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.list(DEFAULT_PAGE, 0))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.list(DEFAULT_PAGE, AdminAuditService.MAXIMUM_PAGE_SIZE + 1))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void recordSavesAuthenticatedActorActionAndTargetDetails() {
        authenticateActor();

        service.record(AdminAuditAction.RUN_RETRY, TARGET_TYPE, TARGET_ID, DETAIL_TEXT);

        ArgumentCaptor<AdminAuditLog> savedCaptor = ArgumentCaptor.forClass(AdminAuditLog.class);
        verify(adminAuditLogRepository).save(savedCaptor.capture());
        AdminAuditLog saved = savedCaptor.getValue();
        assertThat(saved.getActorUserId()).isEqualTo(ACTOR_USER_ID);
        assertThat(saved.getActorUsername()).isEqualTo(ACTOR_USERNAME);
        assertThat(saved.getAction()).isEqualTo(AdminAuditAction.RUN_RETRY);
        assertThat(saved.getTargetType()).isEqualTo(TARGET_TYPE);
        assertThat(saved.getTargetId()).isEqualTo(TARGET_ID);
        assertThat(saved.getDetail()).isEqualTo(DETAIL_TEXT);
        assertThat(saved.getCreatedAt()).isNotNull();
    }

    @Test
    void recordWithoutDetailOrTargetPersistsNullOptionalFields() {
        authenticateActor();
        when(adminAuditLogRepository.save(any(AdminAuditLog.class))).thenAnswer(invocation -> invocation.getArgument(0));

        service.record(AdminAuditAction.PIPELINE_PAUSE);

        ArgumentCaptor<AdminAuditLog> savedCaptor = ArgumentCaptor.forClass(AdminAuditLog.class);
        verify(adminAuditLogRepository).save(savedCaptor.capture());
        AdminAuditLog saved = savedCaptor.getValue();
        assertThat(saved.getAction()).isEqualTo(AdminAuditAction.PIPELINE_PAUSE);
        assertThat(saved.getTargetType()).isNull();
        assertThat(saved.getTargetId()).isNull();
        assertThat(saved.getDetail()).isNull();
    }

    private void authenticateActor() {
        User admin = new User();
        admin.setId(ACTOR_USER_ID);
        admin.setUsername(ACTOR_USERNAME);
        admin.setRole(Role.ADMIN);
        admin.setTwoFactorEnabled(true);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(new UserPrincipal(admin), null, null));
    }
}
