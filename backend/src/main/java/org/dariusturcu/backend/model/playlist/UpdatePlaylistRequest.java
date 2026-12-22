package org.dariusturcu.backend.model.playlist;

import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record UpdatePlaylistRequest(
        @Size(max = 255, message = "Playlist name must be at most 255 characters")
        String name,

        @Pattern(
                regexp = "^([cC][bB][aA]6[fF]7|[fF][aA][bB]387|[aA]6[eE]3[aA]1|89[bB]4[fF][aA]|[fF]5[cC]2[eE]7|[fF]9[eE]2[aA][fF]|94[eE]2[dD]5|[eE]78284)$",
                message = "Must be an approved playlist color")
        String color,

        @Size(max = Playlist.MAX_DESCRIPTION_LENGTH, message = "Description must be at most " + Playlist.MAX_DESCRIPTION_LENGTH + " characters")
        String description
) {
}
