package org.dariusturcu.backend.model.song;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record SongMetadataLookupRequest(
        @NotBlank(message = "YouTube URL or ID is required")
        @Size(max = 2000, message = "YouTube URL or ID must be at most 2000 characters")
        String youtubeUrl
) {
}
