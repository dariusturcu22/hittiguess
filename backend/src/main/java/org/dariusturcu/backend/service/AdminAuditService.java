package org.dariusturcu.backend.service;

import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.model.admin.AdminAuditAction;
import org.dariusturcu.backend.model.admin.AdminAuditLog;
import org.dariusturcu.backend.model.admin.AdminAuditLogDTO;
import org.dariusturcu.backend.model.admin.AdminAuditLogPageDTO;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.AdminAuditLogRepository;
import org.dariusturcu.backend.security.util.SecurityUtils;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;

import java.util.List;

/**
 * Writes one append-only row per admin write action. The actor is the authenticated admin that
 * triggered the action, read from the security context at call time.
 */
@Service
@RequiredArgsConstructor
public class AdminAuditService {

    public static final int DEFAULT_PAGE_SIZE = 50;
    public static final int MAXIMUM_PAGE_SIZE = 100;
    private static final int MINIMUM_PAGE_SIZE = 1;
    private static final int FIRST_PAGE = 0;

    private final AdminAuditLogRepository adminAuditLogRepository;

    public AdminAuditLogPageDTO list(Integer page, Integer size) {
        int resolvedPage = resolvePage(page);
        int pageSize = resolvePageSize(size);
        Pageable pageable = PageRequest.of(resolvedPage, pageSize);
        Page<AdminAuditLog> entries = adminAuditLogRepository.findAllByOrderByCreatedAtDescIdDesc(pageable);
        List<AdminAuditLogDTO> items = entries.getContent().stream().map(AdminAuditService::toDto).toList();
        return new AdminAuditLogPageDTO(
                items,
                resolvedPage,
                pageSize,
                entries.getTotalElements(),
                entries.getTotalPages());
    }

    private static AdminAuditLogDTO toDto(AdminAuditLog entry) {
        return new AdminAuditLogDTO(
                entry.getId(),
                entry.getActorUserId(),
                entry.getActorUsername(),
                entry.getAction(),
                entry.getTargetType(),
                entry.getTargetId(),
                entry.getDetail(),
                entry.getCreatedAt());
    }

    private static int resolvePage(Integer page) {
        if (page == null) {
            return FIRST_PAGE;
        }
        if (page < FIRST_PAGE) {
            throw new IllegalArgumentException("Page must be " + FIRST_PAGE + " or greater");
        }
        return page;
    }

    private static int resolvePageSize(Integer size) {
        if (size == null) {
            return DEFAULT_PAGE_SIZE;
        }
        if (size < MINIMUM_PAGE_SIZE || size > MAXIMUM_PAGE_SIZE) {
            throw new IllegalArgumentException(
                    "Page size must be between " + MINIMUM_PAGE_SIZE + " and " + MAXIMUM_PAGE_SIZE);
        }
        return size;
    }

    public void record(AdminAuditAction action) {
        record(action, null, null, null);
    }

    public void record(AdminAuditAction action, String targetType, String targetId) {
        record(action, targetType, targetId, null);
    }

    public void record(AdminAuditAction action, String targetType, String targetId, String detail) {
        User actor = SecurityUtils.getCurrentUser();
        AdminAuditLog entry = new AdminAuditLog();
        entry.setActorUserId(actor.getId());
        entry.setActorUsername(actor.getUsername());
        entry.setAction(action);
        entry.setTargetType(targetType);
        entry.setTargetId(targetId);
        entry.setDetail(detail);
        adminAuditLogRepository.save(entry);
    }
}
