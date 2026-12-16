package org.dariusturcu.backend.model.playlist;

import jakarta.validation.constraints.NotNull;
import org.dariusturcu.backend.model.song.SongDTO;

import java.util.List;

public record PlaylistSongPageDTO(
        @NotNull
        List<SongDTO> items,
        @NotNull
        int page,
        @NotNull
        int size,
        @NotNull
        long totalElements,
        @NotNull
        boolean hasMore) {
}
