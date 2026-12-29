package org.dariusturcu.backend.model.user;

import org.dariusturcu.backend.model.playlist.PlaylistSummaryDTO;

import java.util.List;

public record UserDetailDTO(
        Long id,
        String username,
        String email,
        String imageUrl,
        String uploadedPictureUrl,
        // The picture the account shows: an image address or a ready-made picture.
        String pictureUrl,
        PictureSource pictureSource,
        String readyMadePicture,
        String provider,
        Role role,
        boolean twoFactorEnabled,
        boolean remotePlayModeAllowed,
        boolean chatMuted,
        boolean howToPlayPromptPending,
        boolean termsAcceptanceRequired,
        List<PlaylistSummaryDTO> playlists
) {
}
