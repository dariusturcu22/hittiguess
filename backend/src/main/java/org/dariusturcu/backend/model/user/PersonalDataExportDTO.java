package org.dariusturcu.backend.model.user;

import org.dariusturcu.backend.model.song.SongDTO;

import java.time.Instant;
import java.util.List;

// The full personal-data dump for the GDPR export endpoint: every field this project holds
// about one account, distinct from UserDetailDTO which only carries what the app's own UI needs.
public record PersonalDataExportDTO(
        Long id,
        String username,
        String email,
        String imageUrl,
        byte[] avatarImage,
        PictureSource pictureSource,
        String readyMadePicture,
        boolean twoFactorEnabled,
        String authProvider,
        String authProviderId,
        Instant createdAt,
        List<PlaylistMembershipExportDTO> playlists,
        List<SongDTO> submittedSongs,
        GroupMembershipExportDTO activeGroup,
        List<ChatMessageExportDTO> chatMessages,
        List<SongReportExportDTO> songReports,
        List<ContentReportExportDTO> contentReports,
        List<SongConfirmationExportDTO> songConfirmations,
        List<SavedPlaylistExportDTO> savedPlaylists,
        List<ImportQuotaUsageExportDTO> importQuotaUsage,
        List<PlaylistImportJobExportDTO> playlistImportJobs,
        List<org.dariusturcu.backend.history.GameSummary> gameHistory,
        List<org.dariusturcu.backend.research.SongPlayObservation> researchObservations
) {
}
