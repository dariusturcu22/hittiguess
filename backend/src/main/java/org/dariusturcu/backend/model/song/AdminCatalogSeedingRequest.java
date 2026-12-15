package org.dariusturcu.backend.model.song;

import jakarta.validation.constraints.Size;
import java.util.List;

/** Admin backlog seeding submission: a playlist link, video IDs/links, or both. */
public record AdminCatalogSeedingRequest(
        @Size(max = 2000, message = "Playlist link must be at most 2000 characters")
        String playlistLink,

        @Size(max = 1000, message = "At most 1000 video IDs can be submitted")
        List<@Size(max = 2000, message = "YouTube ID or link must be at most 2000 characters") String> youtubeIds) {
}
