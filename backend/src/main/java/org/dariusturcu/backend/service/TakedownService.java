package org.dariusturcu.backend.service;

import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.exception.ResourceType;
import org.dariusturcu.backend.model.admin.AdminAuditAction;
import org.dariusturcu.backend.model.moderation.BlockedVideo;
import org.dariusturcu.backend.model.moderation.ContentReportStatus;
import org.dariusturcu.backend.model.moderation.ContentReportTargetType;
import org.dariusturcu.backend.model.moderation.TakedownRequest;
import org.dariusturcu.backend.model.moderation.TakedownTargetDTO;
import org.dariusturcu.backend.model.moderation.TakedownTargetType;
import org.dariusturcu.backend.model.playlist.Playlist;
import org.dariusturcu.backend.model.song.AlternateYoutubeId;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.user.AuthProvider;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.pipeline.AdminSongPipelineService;
import org.dariusturcu.backend.repository.AlternateYoutubeIdRepository;
import org.dariusturcu.backend.repository.BlockedVideoRepository;
import org.dariusturcu.backend.repository.ContentReportRepository;
import org.dariusturcu.backend.repository.MemberRepository;
import org.dariusturcu.backend.repository.PlayerRepository;
import org.dariusturcu.backend.repository.PlaylistMembershipRepository;
import org.dariusturcu.backend.repository.PlaylistRepository;
import org.dariusturcu.backend.repository.SongRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

/**
 * Permanent removal of content named in a copyright or abuse notice. Every takedown writes one
 * audit log entry, in the same transaction as the removal, with the removed text and the reason.
 */
@Service
@RequiredArgsConstructor
@Transactional
public class TakedownService {

    static final int MAX_RECORDED_LABEL_LENGTH = 200;

    private final PlaylistRepository playlistRepository;
    private final PlaylistRemovalService playlistRemovalService;
    private final SongRepository songRepository;
    private final AdminSongPipelineService adminSongPipelineService;
    private final UserRepository userRepository;
    private final MemberRepository memberRepository;
    private final PlaylistMembershipRepository playlistMembershipRepository;
    private final PlayerRepository playerRepository;
    private final ContentReportRepository contentReportRepository;
    private final AdminAuditService auditService;
    private final AlternateYoutubeIdRepository alternateYoutubeIdRepository;
    private final BlockedVideoRepository blockedVideoRepository;

    // Playlists and songs are named by id, profile pictures by the account's username.
    @Transactional(readOnly = true)
    public TakedownTargetDTO findTarget(TakedownTargetType targetType, String reference) {
        String trimmedReference = reference.strip();
        if (targetType == TakedownTargetType.PROFILE_PICTURES) {
            // Guests only carry ready-made pictures.
            List<User> accounts = userRepository.findByUsernameIgnoreCase(trimmedReference).stream()
                    .filter(candidate -> candidate.getAuthProvider() != AuthProvider.GUEST)
                    .toList();
            if (accounts.size() != 1) {
                throw new IllegalArgumentException("No single account has that username");
            }
            User account = accounts.getFirst();
            return new TakedownTargetDTO(targetType, account.getId(), account.getUsername(), null);
        }
        long targetId = parseId(trimmedReference);
        if (targetType == TakedownTargetType.PLAYLIST) {
            Playlist playlist = playlist(targetId);
            return new TakedownTargetDTO(
                    targetType, targetId, nameOf(playlist), playlist.getOwner().getUsername());
        }
        return new TakedownTargetDTO(targetType, targetId, titleOf(song(targetId)), null);
    }

    public void takeDown(TakedownRequest request) {
        Long targetId = request.targetId();
        String reason = request.reason().strip();
        switch (request.targetType()) {
            case PLAYLIST -> {
                Playlist playlist = playlist(targetId);
                String label = nameOf(playlist);
                closeOpenReports(ContentReportTargetType.PLAYLIST, targetId);
                playlistRemovalService.deleteWithDependents(playlist);
                record(AdminAuditAction.PLAYLIST_TAKEDOWN, ContentReportTargetType.PLAYLIST.name(),
                        targetId, label, reason);
            }
            case PROFILE_PICTURES -> {
                User account = userRepository.findById(targetId)
                        .orElseThrow(() -> new ResourceNotFoundException(ResourceType.USER, targetId));
                if (account.getAuthProvider() == AuthProvider.GUEST) {
                    throw new IllegalArgumentException("Guests only use ready-made pictures");
                }
                String label = account.getUsername();
                closeOpenReports(ContentReportTargetType.USER, targetId);
                String readyMadePictureUrl = account.getReadyMadePictureUrl();
                memberRepository.replaceAvatarUrlsOfUser(targetId, readyMadePictureUrl);
                playlistMembershipRepository.replaceAvatarUrlsOfUser(targetId, readyMadePictureUrl);
                playerRepository.replaceAvatarUrlsOfUser(targetId, readyMadePictureUrl);
                userRepository.removePictures(targetId);
                record(AdminAuditAction.PICTURES_TAKEDOWN, ContentReportTargetType.USER.name(),
                        targetId, label, reason);
            }
            case SONG -> {
                Song removedSong = song(targetId);
                String label = titleOf(removedSong);
                blockVideos(removedSong);
                adminSongPipelineService.delete(targetId);
                record(AdminAuditAction.SONG_TAKEDOWN, TakedownTargetType.SONG.name(), targetId, label, reason);
            }
        }
    }

    // Runs before the delete, which removes the alternate upload ids.
    private void blockVideos(Song song) {
        List<String> youtubeIds = new ArrayList<>(alternateYoutubeIdRepository.findBySongId(song.getId()).stream()
                .map(AlternateYoutubeId::getYoutubeId)
                .toList());
        if (song.getYoutubeId() != null) {
            youtubeIds.add(song.getYoutubeId());
        }
        Instant blockedAt = Instant.now();
        blockedVideoRepository.saveAll(youtubeIds.stream()
                .map(youtubeId -> new BlockedVideo(youtubeId, blockedAt))
                .toList());
    }

    private void record(AdminAuditAction action, String targetType, Long targetId, String label, String reason) {
        String recordedLabel = label.length() > MAX_RECORDED_LABEL_LENGTH
                ? label.substring(0, MAX_RECORDED_LABEL_LENGTH)
                : label;
        auditService.record(action, targetType, String.valueOf(targetId),
                "\"" + recordedLabel + "\". Reason: " + reason);
    }

    private void closeOpenReports(ContentReportTargetType targetType, Long targetId) {
        Instant closedAt = Instant.now();
        contentReportRepository.findByTargetTypeAndTargetIdAndStatus(targetType, targetId, ContentReportStatus.OPEN)
                .forEach(report -> report.close(ContentReportStatus.UPHELD, closedAt));
    }

    private Playlist playlist(Long playlistId) {
        return playlistRepository.findById(playlistId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.PLAYLIST, playlistId));
    }

    private Song song(Long songId) {
        return songRepository.findById(songId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.SONG, songId));
    }

    private static String nameOf(Playlist playlist) {
        return Objects.requireNonNullElse(playlist.getName(), "");
    }

    private static String titleOf(Song song) {
        return Objects.requireNonNullElse(song.getTitle(), "");
    }

    private static long parseId(String reference) {
        try {
            return Long.parseLong(reference);
        } catch (NumberFormatException notANumber) {
            throw new IllegalArgumentException("Enter a link or a numeric id");
        }
    }
}
