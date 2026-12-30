package org.dariusturcu.backend.model.mapper;

import org.dariusturcu.backend.model.song.*;

import org.dariusturcu.backend.model.user.UserSummaryDTO;
import org.springframework.stereotype.Component;

import java.time.Instant;
import org.dariusturcu.backend.service.SongDurationRefreshService;

@Component
public class SongMapper {
    public SongDTO toDTO(Song song) {
        return toDTO(song, song.getAddedBy() != null
                ? new UserSummaryDTO(song.getAddedBy().getId(), song.getAddedBy().getUsername())
                : null);
    }

    /** Maps a song as part of a playlist, where addedBy is the account that put it there. */
    public SongDTO toDTO(Song song, UserSummaryDTO addedBy) {
        return new SongDTO(
                song.getId(),
                song.getArtists().stream().map(artist -> new SongArtistDTO(artist.getName(), artist.getRole())).toList(),
                song.getTitle(),
                song.getKnownReleaseYear(),
                song.getYoutubeId(),
                song.getColor(),
                song.getGenre(),
                song.getCountry() != null ? song.getCountry() : Country.NONE,
                song.getVerificationStatus(),
                song.getConfidence(),
                needsUserAttention(song),
                song.getVerificationStatus() != VerificationStatus.VERIFIED,
                addedBy,
                song.getDurationFetchedAt() != null && song.getDurationFetchedAt().isAfter(Instant.now().minus(SongDurationRefreshService.RETENTION))
                        ? song.getDurationSeconds() : null
        );
    }

    private boolean needsUserAttention(Song song) {
        return song.getVerificationStatus() == VerificationStatus.MANUAL_ENTRY
                || (song.getVerificationStatus() == VerificationStatus.NEEDS_REVIEW
                && "low".equalsIgnoreCase(song.getConfidence()));
    }

    public Song toEntity(CreateSongRequest request) {
        Song newSong = new Song();
        setSingleMainArtist(newSong, request.artist());
        newSong.setTitle(request.title());
        newSong.setReleaseYear(request.releaseYear());
        newSong.setYoutubeId(request.youtubeId());
        newSong.setColor(request.color());
        newSong.setCountry(request.country() != null ? request.country() : Country.NONE);

        return newSong;
    }

    public Song updateEntity(Song song, UpdateSongRequest request) {
        // artist is @NotBlank on the request, always present, no need to guess whether it
        // was omitted; the request carries a single artist string, so an edit replaces
        // the whole list with a single MAIN artist rather than adjusting one entry.
        setSingleMainArtist(song, request.artist());
        if (request.title() != null) {
            song.setTitle(request.title());
        }
        // releaseYear is required and @Min-validated on the request, always present by the time
        // it gets here, no need to guess whether it was omitted the way a 0 check would.
        song.setReleaseYear(request.releaseYear());
        if (request.youtubeId() != null) {
            if (!request.youtubeId().equals(song.getYoutubeId())) {
                song.clearOfficialDuration();
            }
            song.setYoutubeId(request.youtubeId());
        }
        if (request.color() != null) {
            song.setColor(request.color());
        }
        if (request.country() != null) {
            song.setCountry(request.country());
        }
        return song;
    }

    private static final int SOLE_ARTIST_DISPLAY_ORDER = 0;

    private void setSingleMainArtist(Song song, String artistName) {
        SongArtist artist = new SongArtist();
        artist.setSong(song);
        artist.setName(artistName);
        artist.setRole(ArtistRole.MAIN);
        artist.setDisplayOrder(SOLE_ARTIST_DISPLAY_ORDER);
        // Hibernate tracks the loaded list for orphan removal and refuses a replacement of it.
        song.getArtists().clear();
        song.getArtists().add(artist);
    }
}
