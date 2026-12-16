package org.dariusturcu.backend.model.song;

import jakarta.validation.constraints.NotNull;

import java.util.List;

public record RecheckCandidatePageDTO(
        @NotNull List<RecheckCandidateDTO> items,
        @NotNull Integer page,
        @NotNull Integer size,
        @NotNull Long totalElements,
        @NotNull Boolean hasMore) {
}
