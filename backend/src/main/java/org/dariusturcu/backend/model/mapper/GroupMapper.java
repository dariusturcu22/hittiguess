package org.dariusturcu.backend.model.mapper;

import org.dariusturcu.backend.model.group.Group;
import org.dariusturcu.backend.model.group.GroupDetailDTO;
import org.dariusturcu.backend.model.group.GroupInvitePreviewDTO;
import org.dariusturcu.backend.model.group.GroupInvitePreviewMemberDTO;
import org.dariusturcu.backend.model.group.GroupStatus;
import org.dariusturcu.backend.model.group.Member;
import org.dariusturcu.backend.model.group.MemberDTO;
import org.dariusturcu.backend.security.util.SecurityUtils;
import org.dariusturcu.backend.service.AudioCheckRules;

import org.springframework.stereotype.Component;
import lombok.RequiredArgsConstructor;

import java.util.List;
import java.util.function.Supplier;

@Component
@RequiredArgsConstructor
public class GroupMapper {
    private final PlaylistMapper playlistMapper;

    public MemberDTO toMemberDTO(Member member) {
        return new MemberDTO(
                member.getId(),
                member.getUser().getId(),
                member.getDisplayName(),
                member.getAvatarUrl(),
                member.isAdmin(),
                member.isConnected(),
                member.isInVoice(),
                member.getJoinedAt(),
                member.effectiveAudioCheckStatus()
        );
    }

    public GroupDetailDTO toDetailDTO(Group group) {
        return toDetailDTO(group, SecurityUtils::getCurrentUserId);
    }

    public GroupInvitePreviewDTO toInvitePreviewDTO(Group group) {
        return new GroupInvitePreviewDTO(
                group.playingMembers().size(),
                group.getPlayMode(),
                group.playingMembers().stream()
                        .map(this::toInvitePreviewMemberDTO)
                        .toList());
    }

    private GroupInvitePreviewMemberDTO toInvitePreviewMemberDTO(Member member) {
        return new GroupInvitePreviewMemberDTO(
                member.getDisplayName(),
                member.getAvatarUrl(),
                member.isAdmin());
    }

    // A null user id marks every per-user flag false. Scheduler-driven paths
    // (session end and abandon run with no authenticated user) use this
    // instead of failing on the missing security context.
    public GroupDetailDTO toDetailDTO(Group group, Long currentUserId) {
        return toDetailDTO(group, () -> currentUserId);
    }

    private GroupDetailDTO toDetailDTO(Group group, Supplier<Long> userIds) {
        return new GroupDetailDTO(
                group.getId(),
                group.getInviteCode(),
                group.getJoinCode(),
                group.getStatus(),
                group.getPlayMode(),
                group.getDjMode(),
                group.getFixedDjMemberId(),
                group.getWinConditionCardCount(),
                // The viewer id is resolved only when a playlist needs it.
                group.getPlaylists().isEmpty()
                        ? List.of()
                        : playlistMapper.toSummaryDTOs(group.getPlaylists(), userIds.get()),
                group.getMembers().stream()
                        .map(this::toMemberDTO)
                        .toList(),
                group.getExpiresAt(),
                group.getDifficultyTier(),
                group.getStatus() == GroupStatus.AUDIO_CHECK ? AudioCheckRules.toDTO(group) : null,
                group.getTvMemberId(),
                group.isConfirmedYearsOnly()
        );
    }
}
