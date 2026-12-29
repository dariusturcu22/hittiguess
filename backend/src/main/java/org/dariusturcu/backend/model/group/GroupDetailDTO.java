package org.dariusturcu.backend.model.group;

import org.dariusturcu.backend.model.playlist.PlaylistSummaryDTO;

import java.time.Instant;
import java.util.List;

public record GroupDetailDTO(
        Long id,
        String inviteCode,
        String joinCode,
        GroupStatus status,
        PlayMode playMode,
        DjMode djMode,
        Long fixedDjMemberId,
        int winConditionCardCount,
        List<PlaylistSummaryDTO> playlists,
        List<MemberDTO> members,
        Instant expiresAt,
        org.dariusturcu.backend.difficulty.DifficultyTier difficultyTier,
        AudioCheckDTO audioCheck,
        Long tvMemberId,
        boolean confirmedYearsOnly) {

    public GroupDetailDTO(Long id, String inviteCode, String joinCode, GroupStatus status, DjMode djMode,
            Long fixedDjMemberId, int winConditionCardCount, List<PlaylistSummaryDTO> playlists,
            List<MemberDTO> members, Instant expiresAt,
            org.dariusturcu.backend.difficulty.DifficultyTier difficultyTier, AudioCheckDTO audioCheck) {
        this(id, inviteCode, joinCode, status, PlayMode.REMOTE, djMode, fixedDjMemberId, winConditionCardCount,
                playlists, members, expiresAt, difficultyTier, audioCheck, null, false);
    }
}
