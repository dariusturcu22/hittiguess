package org.dariusturcu.backend.model.group;

import java.util.Set;

// A partial update: any null field is left unchanged. playlistIds, when
// present, replaces the group's whole playlist set rather than merging into it.
public record UpdateGroupSettingsRequest(
        Set<Long> playlistIds,
        DjMode djMode,
        Integer winConditionCardCount,
        Long fixedDjMemberId,
        org.dariusturcu.backend.difficulty.DifficultyTier difficultyTier,
        PlayMode playMode,
        // Turns TV mode on for tvMemberId, or off.
        Boolean tvEnabled,
        Long tvMemberId,
        Boolean confirmedYearsOnly) {
    public UpdateGroupSettingsRequest(Set<Long> playlistIds, DjMode djMode,
            Integer winConditionCardCount, Long fixedDjMemberId,
            org.dariusturcu.backend.difficulty.DifficultyTier difficultyTier, PlayMode playMode,
            Boolean tvEnabled, Long tvMemberId) {
        this(playlistIds, djMode, winConditionCardCount, fixedDjMemberId, difficultyTier, playMode, tvEnabled, tvMemberId, null);
    }

    public UpdateGroupSettingsRequest(Set<Long> playlistIds, DjMode djMode,
            Integer winConditionCardCount, Long fixedDjMemberId,
            org.dariusturcu.backend.difficulty.DifficultyTier difficultyTier, PlayMode playMode) {
        this(playlistIds, djMode, winConditionCardCount, fixedDjMemberId, difficultyTier, playMode, null, null);
    }

    public UpdateGroupSettingsRequest(Set<Long> playlistIds, DjMode djMode,
            Integer winConditionCardCount, Long fixedDjMemberId,
            org.dariusturcu.backend.difficulty.DifficultyTier difficultyTier) {
        this(playlistIds, djMode, winConditionCardCount, fixedDjMemberId, difficultyTier, null, null, null);
    }

    public UpdateGroupSettingsRequest(Set<Long> playlistIds, DjMode djMode,
            Integer winConditionCardCount, Long fixedDjMemberId) {
        this(playlistIds, djMode, winConditionCardCount, fixedDjMemberId, null, null, null, null);
    }
}
