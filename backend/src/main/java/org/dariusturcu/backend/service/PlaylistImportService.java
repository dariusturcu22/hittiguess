package org.dariusturcu.backend.service;

import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.exception.ResourceType;
import org.dariusturcu.backend.model.playlist.ImportFromPlaylistResultDTO;
import org.dariusturcu.backend.model.playlist.Playlist;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.PlaylistRepository;
import org.dariusturcu.backend.security.util.SecurityUtils;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import lombok.RequiredArgsConstructor;

import java.util.List;

/** Links existing catalog songs between playlists without running the metadata pipeline. */
@Service
@RequiredArgsConstructor
@Transactional
public class PlaylistImportService {

    private final PlaylistRepository playlistRepository;
    private final PlaylistAccessService playlistAccessService;

    private Playlist findPlaylist(Long playlistId) {
        return playlistRepository.findById(playlistId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.PLAYLIST, playlistId));
    }

    public ImportFromPlaylistResultDTO importFromPlaylist(Long targetPlaylistId, Long sourcePlaylistId) {
        User currentUser = SecurityUtils.getCurrentUser();

        playlistAccessService.requireRead(findPlaylist(sourcePlaylistId), currentUser);
        playlistAccessService.requireWrite(findPlaylist(targetPlaylistId), currentUser);

        int importedCount = playlistRepository.linkSongsOfPlaylist(sourcePlaylistId, targetPlaylistId, currentUser.getId());
        int skippedCount = Math.toIntExact(playlistRepository.countSongs(sourcePlaylistId)) - importedCount;

        return new ImportFromPlaylistResultDTO(importedCount, skippedCount);
    }

    @Transactional(readOnly = true)
    public void requireWritableTarget(Long targetPlaylistId) {
        playlistAccessService.requireWrite(findPlaylist(targetPlaylistId), SecurityUtils.getCurrentUser());
    }

    /** Links catalog songs into a playlist; songs already in it stay as they are. */
    public void addResolvedSongIds(Long targetPlaylistId, List<Long> resolvedSongIds) {
        User currentUser = SecurityUtils.getCurrentUser();
        playlistAccessService.requireWrite(findPlaylist(targetPlaylistId), currentUser);
        if (!resolvedSongIds.isEmpty()) {
            playlistRepository.linkSongs(targetPlaylistId, resolvedSongIds, currentUser.getId());
        }
    }
}
