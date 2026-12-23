package org.dariusturcu.backend.model.moderation;

import jakarta.validation.constraints.NotNull;

import java.util.List;

/** One page of the review queue. The totals count reported targets, not single reports. */
public record AdminContentReportPageDTO(
        @NotNull List<AdminContentReportItemDTO> items,
        @NotNull Integer page,
        @NotNull Integer size,
        @NotNull Long totalElements,
        @NotNull Integer totalPages) {
}
