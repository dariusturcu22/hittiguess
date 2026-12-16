package org.dariusturcu.backend.model.playlist;

import jakarta.validation.constraints.NotNull;
import org.dariusturcu.backend.model.song.SongDTO;

import java.util.List;
import java.util.Set;
import java.time.Instant;

public record PlaylistDetailDTO(
        @NotNull
        Long id,
        @NotNull
        String name,
        @NotNull
        String color,
        String description,
        String inviteCode,
        @NotNull
        int songCount,
        List<SongDTO> songs,
        @NotNull
        List<String> previewYoutubeIds,
        @NotNull
        int needsReviewCount,
        Long firstNeedsReviewSongId,
        @NotNull
        Long ownerId,
        @NotNull
        Set<PlaylistMemberDTO> members,
        boolean isPublic,
        Instant createdAt) {
}
