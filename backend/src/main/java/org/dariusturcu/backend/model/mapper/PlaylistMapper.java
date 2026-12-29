package org.dariusturcu.backend.model.mapper;

import org.dariusturcu.backend.model.playlist.Playlist;
import org.dariusturcu.backend.model.playlist.PlaylistDetailDTO;
import org.dariusturcu.backend.model.playlist.PlaylistInvitePreviewDTO;
import org.dariusturcu.backend.model.playlist.PlaylistMemberDTO;
import org.dariusturcu.backend.model.playlist.PlaylistMembership;
import org.dariusturcu.backend.model.playlist.PlaylistReviewFacts;
import org.dariusturcu.backend.model.playlist.PlaylistSongCount;
import org.dariusturcu.backend.model.playlist.PlaylistSummaryDTO;
import org.dariusturcu.backend.model.playlist.PublicPlaylistSummaryDTO;
import org.dariusturcu.backend.model.playlist.UpdatePlaylistRequest;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.song.SongDTO;
import org.dariusturcu.backend.model.user.UserSummaryDTO;

import org.dariusturcu.backend.repository.PlaylistRepository;
import org.dariusturcu.backend.repository.PlaylistSongAdder;
import org.springframework.stereotype.Component;
import lombok.RequiredArgsConstructor;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Component
@RequiredArgsConstructor
public class PlaylistMapper {
    private static final int COVER_PREVIEW_SONG_COUNT = 4;

    private final SongMapper songMapper;
    private final PlaylistRepository playlistRepository;

    // Song counts and cover previews come from two queries for the whole list, so no song is loaded.
    private record CardFacts(Map<Long, Long> songCounts, Map<Long, List<String>> previewYoutubeIds) {
        int songCount(Playlist playlist) {
            return Math.toIntExact(songCounts.getOrDefault(playlist.getId(), 0L));
        }

        List<String> previews(Playlist playlist) {
            return previewYoutubeIds.getOrDefault(playlist.getId(), List.of());
        }
    }

    private CardFacts cardFacts(Collection<Playlist> playlists) {
        if (playlists.isEmpty()) {
            return new CardFacts(Map.of(), Map.of());
        }
        List<Long> playlistIds = playlists.stream().map(Playlist::getId).toList();
        Map<Long, Long> songCounts = playlistRepository.countSongsByPlaylistIds(playlistIds).stream()
                .collect(Collectors.toMap(PlaylistSongCount::playlistId, PlaylistSongCount::songCount));
        Map<Long, List<String>> previewYoutubeIds = new HashMap<>();
        playlistRepository.findPreviewSongs(playlistIds, COVER_PREVIEW_SONG_COUNT).forEach(previewSong ->
                previewYoutubeIds.computeIfAbsent(previewSong.getPlaylistId(), playlistId -> new ArrayList<>())
                        .add(previewSong.getYoutubeId()));
        return new CardFacts(songCounts, previewYoutubeIds);
    }

    public PlaylistSummaryDTO toSummaryDTO(Playlist playlist, Long userId) {
        return toSummaryDTO(playlist, userId, cardFacts(List.of(playlist)));
    }

    public List<PlaylistSummaryDTO> toSummaryDTOs(Collection<Playlist> playlists, Long userId) {
        CardFacts facts = cardFacts(playlists);
        return playlists.stream()
                .map(playlist -> toSummaryDTO(playlist, userId, facts))
                .toList();
    }

    private PlaylistSummaryDTO toSummaryDTO(Playlist playlist, Long userId, CardFacts facts) {
        return new PlaylistSummaryDTO(
                playlist.getId(),
                playlist.getName(),
                playlist.getColor(),
                facts.songCount(playlist),
                facts.previews(playlist),
                playlist.getOwner().getId().equals(userId)
        );
    }

    // The song list is null when the caller reads songs page by page; the other song facts then come from queries.
    private record SongFacts(int songCount, List<SongDTO> songs, List<String> previewYoutubeIds,
                             int needsReviewCount, Long firstNeedsReviewSongId) {
    }

    private SongFacts songFacts(Playlist playlist, boolean includeSongs) {
        if (!includeSongs) {
            CardFacts facts = cardFacts(List.of(playlist));
            PlaylistReviewFacts review = playlistRepository.findReviewFacts(playlist.getId());
            return new SongFacts(facts.songCount(playlist), null, facts.previews(playlist),
                    Math.toIntExact(review.needsReviewCount()), review.firstSongId());
        }
        List<SongDTO> songs = toSongDTOs(playlist.getId(), playlist.getSongs());
        List<String> previewYoutubeIds = songs.stream()
                .map(SongDTO::youtubeId)
                .limit(COVER_PREVIEW_SONG_COUNT)
                .toList();
        List<Long> needsReviewSongIds = songs.stream()
                .filter(SongDTO::needsUserAttention)
                .map(SongDTO::id)
                .toList();
        return new SongFacts(playlist.getSongCount(), songs, previewYoutubeIds, needsReviewSongIds.size(),
                needsReviewSongIds.stream().findFirst().orElse(null));
    }

    public List<SongDTO> toSongDTOs(Long playlistId, List<Song> songs) {
        if (songs.isEmpty()) {
            return List.of();
        }
        List<Long> songIds = songs.stream().map(Song::getId).toList();
        Map<Long, UserSummaryDTO> addersBySongId = playlistRepository.findSongAdders(playlistId, songIds).stream()
                .collect(Collectors.toMap(PlaylistSongAdder::getSongId,
                        adder -> new UserSummaryDTO(adder.getUserId(), adder.getUsername())));
        return songs.stream()
                .map(song -> songMapper.toDTO(song, addersBySongId.get(song.getId())))
                .toList();
    }

    public SongDTO toSongDTO(Long playlistId, Song song) {
        return toSongDTOs(playlistId, List.of(song)).getFirst();
    }

    public PlaylistDetailDTO toDetailDTO(Playlist playlist) {
        return toDetailDTO(playlist, true, true);
    }

    public PlaylistDetailDTO toDetailDTOForViewer(Playlist playlist, Long viewerId) {
        return toDetailDTOForViewer(playlist, viewerId, true);
    }

    public PlaylistDetailDTO toDetailDTOForViewer(Playlist playlist, Long viewerId, boolean includeSongs) {
        boolean viewerIsMember = playlist.getOwner().getId().equals(viewerId)
                || playlist.getMemberships().stream()
                        .anyMatch(membership -> membership.getUser().getId().equals(viewerId));
        return toDetailDTO(playlist, viewerIsMember, includeSongs);
    }

    // A viewer outside the playlist gets no invite code and sees only the owner among the members.
    private PlaylistDetailDTO toDetailDTO(Playlist playlist, boolean viewerIsMember, boolean includeSongs) {
        Long ownerId = playlist.getOwner().getId();
        SongFacts facts = songFacts(playlist, includeSongs);
        return new PlaylistDetailDTO(
                playlist.getId(),
                playlist.getName(),
                playlist.getColor(),
                playlist.getDescription(),
                viewerIsMember ? playlist.getInviteCode() : null,
                facts.songCount(),
                facts.songs(),
                facts.previewYoutubeIds(),
                facts.needsReviewCount(),
                facts.firstNeedsReviewSongId(),
                ownerId,
                playlist.getMemberships().stream()
                        .filter(membership -> viewerIsMember || membership.getUser().getId().equals(ownerId))
                        .map(membership -> toMemberDTO(membership, membership.getUser().getId().equals(ownerId)))
                        .collect(Collectors.toSet()),
                playlist.isPublic(),
                playlist.getCreatedAt()
        );
    }

    public PublicPlaylistSummaryDTO toPublicSummaryDTO(Playlist playlist) {
        return toPublicSummaryDTO(playlist, cardFacts(List.of(playlist)));
    }

    public List<PublicPlaylistSummaryDTO> toPublicSummaryDTOs(Collection<Playlist> playlists) {
        CardFacts facts = cardFacts(playlists);
        return playlists.stream()
                .map(playlist -> toPublicSummaryDTO(playlist, facts))
                .toList();
    }

    private PublicPlaylistSummaryDTO toPublicSummaryDTO(Playlist playlist, CardFacts facts) {
        return new PublicPlaylistSummaryDTO(
                playlist.getId(),
                playlist.getName(),
                playlist.getColor(),
                facts.songCount(playlist),
                new UserSummaryDTO(playlist.getOwner().getId(), playlist.getOwner().getUsername()),
                facts.previews(playlist)
        );
    }

    public PlaylistMemberDTO toMemberDTO(PlaylistMembership membership, boolean owner) {
        return new PlaylistMemberDTO(
                membership.getUser().getId(),
                membership.getUser().getUsername(),
                membership.getDisplayName(),
                membership.getAvatarUrl(),
                owner,
                membership.isCanRead(),
                membership.isCanWrite(),
                membership.isCanDelete(),
                membership.getJoinedAt()
        );
    }

    public PlaylistInvitePreviewDTO toInvitePreviewDTO(Playlist playlist) {
        Long ownerId = playlist.getOwner().getId();
        return new PlaylistInvitePreviewDTO(
                playlist.getName(),
                playlist.getColor(),
                Math.toIntExact(playlistRepository.countSongs(playlist.getId())),
                playlist.getMemberships().stream()
                        .map(membership -> toMemberDTO(membership, membership.getUser().getId().equals(ownerId)))
                        .toList()
        );
    }

    public Playlist updateEntity(Playlist playlist, UpdatePlaylistRequest request) {
        if (request.name() != null && !request.name().isBlank()) {
            playlist.setName(request.name());
        }
        if (request.color() != null) {
            playlist.setColor(request.color());
        }
        if (request.description() != null) {
            playlist.setDescription(request.description().isBlank() ? null : request.description());
        }
        return playlist;
    }
}
