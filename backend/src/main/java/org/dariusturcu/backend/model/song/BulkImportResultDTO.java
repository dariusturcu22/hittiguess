package org.dariusturcu.backend.model.song;

import java.util.Set;

/** Outcome of a user bulk import: known, resolved, and unresolved YouTube IDs. */
public record BulkImportResultDTO(
        Set<String> alreadyKnownYoutubeIds,
        Set<String> resolvedYoutubeIds,
        Set<String> unresolvedYoutubeIds) {
}
