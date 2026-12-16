package org.dariusturcu.backend.model.playlist;

import jakarta.validation.constraints.NotNull;

import java.util.List;

public record PublicPlaylistPageDTO(
        @NotNull
        List<PublicPlaylistSummaryDTO> items,
        @NotNull
        int page,
        @NotNull
        int size,
        @NotNull
        long totalElements,
        @NotNull
        boolean hasMore) {
}
