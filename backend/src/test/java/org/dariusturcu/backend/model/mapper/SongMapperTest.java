package org.dariusturcu.backend.model.mapper;

import org.dariusturcu.backend.model.song.CreateSongRequest;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.song.SongDTO;
import org.dariusturcu.backend.model.song.UpdateSongRequest;
import org.dariusturcu.backend.model.song.VerificationStatus;
import org.dariusturcu.backend.model.user.User;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

import static org.assertj.core.api.Assertions.assertThat;

class SongMapperTest {

    @Test
    void durationIsAvailableOnlyWhileOfficialDataIsFresh() {
        Song song = songWithGenre(null);
        int officialDurationSeconds = 210;
        song.recordOfficialDuration(officialDurationSeconds);
        assertThat(songMapper.toDTO(song).durationSeconds()).isEqualTo(officialDurationSeconds);
        song.setDurationFetchedAt(java.time.Instant.now().minus(org.dariusturcu.backend.service.SongDurationRefreshService.RETENTION));
        assertThat(songMapper.toDTO(song).durationSeconds()).isNull();
        song.recordOfficialDuration(null);
        assertThat(songMapper.toDTO(song).durationSeconds()).isNull();
    }

    private final SongMapper songMapper = new SongMapper();

    private Song songWithGenre(String genre) {
        Song song = new Song();
        song.setId(1L);
        song.setTitle("Title");
        song.setYoutubeId("dQw4w9WgXcQ");
        song.setGenre(genre);
        User addedBy = new User();
        addedBy.setId(10L);
        addedBy.setUsername("added-by-user");
        song.setAddedBy(addedBy);
        return song;
    }

    private CreateSongRequest anyCreateRequest() {
        return new CreateSongRequest("Artist", "Title", 2000, "dQw4w9WgXcQ", "abcdef", null);
    }

    private UpdateSongRequest anyUpdateRequest() {
        return new UpdateSongRequest("Artist", "Title", 2000, "dQw4w9WgXcQ", "abcdef", null);
    }

    @Test
    void toDTOMapsGenreStraightThrough() {
        Song song = songWithGenre("Alternative Rock");

        SongDTO dto = songMapper.toDTO(song);

        assertThat(dto.genre()).isEqualTo("Alternative Rock");
    }

    @Test
    void toDTOMapsANullGenreAsNull() {
        Song song = songWithGenre(null);

        SongDTO dto = songMapper.toDTO(song);

        assertThat(dto.genre()).isNull();
    }

    @Test
    void toDTODoesNotRequireUserAttentionForAMediumConfidencePipelineResult() {
        Song song = songWithGenre(null);
        song.setVerificationStatus(VerificationStatus.NEEDS_REVIEW);
        song.setConfidence("medium");

        SongDTO dto = songMapper.toDTO(song);

        assertThat(dto.needsUserAttention()).isFalse();
    }

    @Test
    void toDTORequiresUserAttentionForALowConfidencePipelineResult() {
        Song song = songWithGenre(null);
        song.setVerificationStatus(VerificationStatus.NEEDS_REVIEW);
        song.setConfidence("low");

        SongDTO dto = songMapper.toDTO(song);

        assertThat(dto.needsUserAttention()).isTrue();
    }

    @Test
    void toEntityNeverSetsAGenreSinceCreateSongRequestHasNoGenreField() {
        Song newSong = songMapper.toEntity(anyCreateRequest());

        assertThat(newSong.getGenre()).isNull();
    }

    @Test
    void changingTheYouTubeIdClearsTheStoredDurationAndMakesTheSongDueAgain() {
        Song song = songWithGenre(null);
        int officialDurationSeconds = 210;
        song.recordOfficialDuration(officialDurationSeconds);

        Song updatedSong = songMapper.updateEntity(song, new UpdateSongRequest("Artist", "Title", 2000, "abcdefghijk", "abcdef", null));

        assertThat(updatedSong.getDurationSeconds()).isNull();
        assertThat(updatedSong.getDurationFetchedAt()).isNull();
    }

    @Test
    void updateEntityLeavesAnExistingGenreUntouchedSinceUpdateSongRequestHasNoGenreField() {
        Song song = songWithGenre("Alternative Rock");

        Song updatedSong = songMapper.updateEntity(song, anyUpdateRequest());

        assertThat(updatedSong.getGenre()).isEqualTo("Alternative Rock");
    }

    @Test
    void toDTOHasNoYearWhenTheStoredYearIsUnknown() {
        Song song = songWithGenre(null);
        song.setReleaseYear(Song.NO_RELEASE_YEAR);

        assertThat(songMapper.toDTO(song).releaseYear()).isNull();
    }

    @Test
    void toDTOKeepsAKnownYear() {
        int knownYear = 1975;
        Song song = songWithGenre(null);
        song.setReleaseYear(knownYear);

        assertThat(songMapper.toDTO(song).releaseYear()).isEqualTo(knownYear);
    }

    @ParameterizedTest
    @EnumSource(VerificationStatus.class)
    void toDTOMarksTheYearUnconfirmedForEveryStatusButVerified(VerificationStatus status) {
        Song song = songWithGenre(null);
        song.setVerificationStatus(status);
        song.setConfidence("high");

        assertThat(songMapper.toDTO(song).yearUnconfirmed()).isEqualTo(status != VerificationStatus.VERIFIED);
    }
}
