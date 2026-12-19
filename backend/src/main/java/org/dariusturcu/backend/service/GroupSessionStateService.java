package org.dariusturcu.backend.service;

import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.exception.ResourceType;
import org.dariusturcu.backend.model.group.AudioCheckStatus;
import org.dariusturcu.backend.model.group.Group;
import org.dariusturcu.backend.model.group.GroupDetailDTO;
import org.dariusturcu.backend.model.group.GroupStatus;
import org.dariusturcu.backend.model.group.Member;
import org.dariusturcu.backend.model.mapper.GroupMapper;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.GroupRepository;
import org.dariusturcu.backend.security.util.SecurityUtils;
import org.dariusturcu.backend.websocket.GroupBroadcastEvent;
import org.dariusturcu.backend.websocket.GroupEventType;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;

@Service
@RequiredArgsConstructor
@Transactional
public class GroupSessionStateService {

    private static final Duration PRE_SESSION_WINDOW = Duration.ofMinutes(30);
    private static final Duration BETWEEN_SESSION_WINDOW = Duration.ofMinutes(30);

    private final GroupRepository groupRepository;
    private final GroupMapper groupMapper;
    private final ApplicationEventPublisher eventPublisher;
    private final GameSessionAdmissionGuard admissionGuard;
    private final GuestService guestService;

    public GroupDetailDTO beginAudioCheck(Long groupId) {
        admissionGuard.requireAdmissionCapacity();
        Group group = groupRepository.findByIdForUpdate(groupId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.GROUP, groupId));
        if (group.getStatus() != GroupStatus.OPEN) {
            throw new ConflictException("This group is already checking audio or playing");
        }
        requireAdmin(group, SecurityUtils.getCurrentUser());

        group.setStatus(GroupStatus.AUDIO_CHECK);
        group.setExpiresAt(Instant.now().plus(PRE_SESSION_WINDOW));
        resetAudioCheckStatuses(group);
        return saveAndBroadcast(group, GroupEventType.AUDIO_CHECK_STARTED);
    }

    public GroupDetailDTO startRoomSession(Long groupId) {
        Group group = groupRepository.findByIdForUpdate(groupId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.GROUP, groupId));
        if (group.getStatus() != GroupStatus.OPEN) {
            throw new ConflictException("This group is already checking audio or playing");
        }
        requireAdmin(group, SecurityUtils.getCurrentUser());

        group.setStatus(GroupStatus.LOCKED);
        group.setExpiresAt(null);
        return saveAndBroadcast(group, GroupEventType.GAME_SESSION_STARTED);
    }

    public GroupDetailDTO recordGameSessionEnded(Long groupId) {
        Group group = groupRepository.findById(groupId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.GROUP, groupId));
        // Guests play one game only and have no account to continue with, so the game ending
        // removes every guest, its member slot and its guest user before the lobby reopens.
        guestService.removeGuestsOfGroup(group);
        group.setStatus(GroupStatus.OPEN);
        group.setExpiresAt(Instant.now().plus(BETWEEN_SESSION_WINDOW));

        Group savedGroup = groupRepository.save(group);
        GroupDetailDTO result = groupMapper.toDetailDTO(savedGroup, null);
        eventPublisher.publishEvent(new GroupBroadcastEvent(GroupEventType.GAME_SESSION_ENDED, result));
        return result;
    }

    public void removeGuestsOfGroup(Group group) {
        guestService.removeGuestsOfGroup(group);
    }

    public void removeGuestOfRemovedMember(Long groupId, Long userId, boolean hasActiveSession) {
        guestService.removeGuestOfRemovedMember(groupId, userId, hasActiveSession);
    }

    private void resetAudioCheckStatuses(Group group) {
        group.getMembers().forEach(member -> {
            member.setAudioCheckStatus(AudioCheckStatus.NOT_SHARED);
            member.setAudioCaptureId(null);
        });
    }

    private GroupDetailDTO saveAndBroadcast(Group group, GroupEventType eventType) {
        Group savedGroup = groupRepository.save(group);
        GroupDetailDTO result = groupMapper.toDetailDTO(savedGroup);
        eventPublisher.publishEvent(new GroupBroadcastEvent(eventType, result));
        return result;
    }

    private void requireAdmin(Group group, User user) {
        boolean isAdmin = group.getMembers().stream()
                .filter(member -> member.getUser().getId().equals(user.getId()))
                .map(Member::isAdmin)
                .findFirst()
                .orElse(false);
        if (!isAdmin) {
            throw new AccessDeniedException("Only the group admin can do this");
        }
    }
}
