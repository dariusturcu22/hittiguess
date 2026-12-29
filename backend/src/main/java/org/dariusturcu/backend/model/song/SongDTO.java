package org.dariusturcu.backend.model.song;

import jakarta.validation.constraints.NotNull;
import org.dariusturcu.backend.model.user.UserSummaryDTO;

import java.util.List;

public record SongDTO(
        @NotNull
        Long id,
        @NotNull
        List<SongArtistDTO> artists,
        @NotNull
        String title,
        Integer releaseYear,
        @NotNull
        String youtubeId,
        String color,
        String genre,
        Country country,
        @NotNull
        VerificationStatus verificationStatus,
        String confidence,
        boolean needsUserAttention,
        boolean yearUnconfirmed,
        UserSummaryDTO addedBy,
        Integer durationSeconds
) {
}
