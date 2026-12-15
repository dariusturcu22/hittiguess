package org.dariusturcu.backend.model.song;

import jakarta.validation.constraints.Size;
import java.util.List;

/** Bulk import submission: playlist link, video IDs/links, or both; links songs to targetPlaylistId if set. */
public record BulkImportRequest(
        @Size(max = 2000, message = "Playlist link must be at most 2000 characters")
        String playlistLink,

        @Size(max = 200, message = "At most 200 video IDs or links can be submitted")
        List<@Size(max = 2000, message = "Video ID or link must be at most 2000 characters") String> videoIdsOrLinks,

        Long targetPlaylistId,

        @Size(max = 255, message = "Import job ID must be at most 255 characters")
        String importJobId) {
}
