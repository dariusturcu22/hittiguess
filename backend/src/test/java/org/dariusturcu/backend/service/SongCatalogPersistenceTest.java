package org.dariusturcu.backend.service;

import org.dariusturcu.backend.repository.BlockedVideoRepository;
import org.dariusturcu.backend.model.ai.AiResponse;
import org.dariusturcu.backend.model.ai.SongMetadataResponse;
import org.dariusturcu.backend.model.song.ArtistRole;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.song.VerificationStatus;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.SongRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SongCatalogPersistenceTest {

    @Test
    void persistsOfficialDurationAndClearsUnavailableRecheckData() {
        int officialDurationSeconds = 210;
        SongMetadataResponse metadata = new SongMetadataResponse("Track", List.of("Artist"), List.of(),
                1999, "abcdef", "high", "source", "reason", "VERIFIED", null, officialDurationSeconds, null);
        Song existing = new Song();
        existing.setYoutubeId(YOUTUBE_ID);
        when(songRepository.findByYoutubeId(YOUTUBE_ID)).thenReturn(List.of(existing));
        when(songRepository.save(org.mockito.ArgumentMatchers.any(Song.class))).thenAnswer(invocation -> invocation.getArgument(0));
        assertThat(catalog().persist(YOUTUBE_ID, metadata, null).getDurationSeconds()).isEqualTo(officialDurationSeconds);
        assertThat(catalog().persist(YOUTUBE_ID, successResponse("VERIFIED").content(), null).getDurationSeconds()).isNull();
    }

    private static final String YOUTUBE_ID = "dQw4w9WgXcQ";
    private static final Long EXISTING_SONG_ID = 6L;
    private static final Integer RESOLVED_SITELINKS_COUNT = 24;

    @Mock
    private SongRepository songRepository;

    @Mock
    private org.dariusturcu.backend.repository.AlternateYoutubeIdRepository alternateYoutubeIdRepository;

    @Mock
    private org.dariusturcu.backend.repository.BlockedVideoRepository blockedVideoRepository;

    private SongCatalogService catalog() {
        return new SongCatalogService(songRepository, alternateYoutubeIdRepository, blockedVideoRepository);
    }

    private AiResponse successResponse(String verificationStatus) {
        SongMetadataResponse content = new SongMetadataResponse(
                "Never Gonna Give You Up", List.of("Rick Astley"), List.of(), 1987, "abcdef",
                "high", "musicbrainz+discogs+wikidata-lock", "All three sources agree", verificationStatus,
                RESOLVED_SITELINKS_COUNT, null, null);
        return new AiResponse(content, "fixture-model", 100L, LocalDateTime.now(), "SUCCESS", null, null);
    }

    @Test
    void persistsTheAiVerificationStatusOntoTheNewSong() {
        when(songRepository.findByYoutubeId(YOUTUBE_ID)).thenReturn(List.of());
        when(songRepository.save(org.mockito.ArgumentMatchers.any(Song.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        Optional<Song> resolvedSong = Optional.of(catalog().persist(YOUTUBE_ID, successResponse("VERIFIED").content(), null));

        assertThat(resolvedSong).isPresent();
        assertThat(resolvedSong.get().getVerificationStatus()).isEqualTo(VerificationStatus.VERIFIED);
    }

    @Test
    void persistsTheWikidataSitelinksCountOntoTheNewSong() {
        when(songRepository.findByYoutubeId(YOUTUBE_ID)).thenReturn(List.of());
        when(songRepository.save(org.mockito.ArgumentMatchers.any(Song.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        Optional<Song> resolvedSong = Optional.of(catalog().persist(YOUTUBE_ID, successResponse("VERIFIED").content(), null));

        assertThat(resolvedSong).isPresent();
        assertThat(resolvedSong.get().getWikidataSitelinksCount()).isEqualTo(RESOLVED_SITELINKS_COUNT);
    }

    @Test
    void reprocessingAnAlreadyKnownYoutubeIdUpdatesTheExistingSongInsteadOfInsertingADuplicate() {
        Song existingSong = new Song();
        existingSong.setId(EXISTING_SONG_ID);
        existingSong.setYoutubeId(YOUTUBE_ID);
        existingSong.setVerificationStatus(VerificationStatus.MANUAL_ENTRY);

        when(songRepository.findByYoutubeId(YOUTUBE_ID)).thenReturn(List.of(existingSong));
        when(songRepository.save(existingSong)).thenReturn(existingSong);

        Optional<Song> resolvedSong = Optional.of(catalog().persist(YOUTUBE_ID, successResponse("VERIFIED").content(), null));

        ArgumentCaptor<Song> savedSongCaptor = ArgumentCaptor.forClass(Song.class);
        verify(songRepository).save(savedSongCaptor.capture());
        assertThat(savedSongCaptor.getValue().getId()).isEqualTo(EXISTING_SONG_ID);
        assertThat(resolvedSong).contains(existingSong);
        assertThat(existingSong.getVerificationStatus()).isEqualTo(VerificationStatus.VERIFIED);
    }

    @Test
    void persistsFeaturedArtistsAsFeaturedRowsBehindTheMainArtist() {
        SongMetadataResponse content = new SongMetadataResponse(
                "Titanium", List.of("David Guetta"), List.of("Sia"), 2011, "abcdef",
                "high", "musicbrainz+discogs+wikidata-lock", "All three sources agree", "VERIFIED",
                RESOLVED_SITELINKS_COUNT, null, null);
        AiResponse response = new AiResponse(content, "fixture-model", 100L, LocalDateTime.now(), "SUCCESS", null, null);
        when(songRepository.findByYoutubeId(YOUTUBE_ID)).thenReturn(List.of());
        when(songRepository.save(org.mockito.ArgumentMatchers.any(Song.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        Optional<Song> resolvedSong = Optional.of(catalog().persist(YOUTUBE_ID, response.content(), null));

        assertThat(resolvedSong).isPresent();
        assertThat(resolvedSong.get().getArtists()).hasSize(2);
        assertThat(resolvedSong.get().getArtists().get(0).getRole()).isEqualTo(ArtistRole.MAIN);
        assertThat(resolvedSong.get().getArtists().get(0).getName()).isEqualTo("David Guetta");
        assertThat(resolvedSong.get().getArtists().get(1).getRole()).isEqualTo(ArtistRole.FEATURED);
        assertThat(resolvedSong.get().getArtists().get(1).getName()).isEqualTo("Sia");
    }

    @Test
    void persistsEveryMainArtistAsItsOwnMainRowInOrder() {
        SongMetadataResponse content = new SongMetadataResponse(
                "Cold Heart", List.of("Elton John", "Dua Lipa"), List.of("Pnau"), 2021, "abcdef",
                "high", "musicbrainz+discogs+wikidata-lock", "All three sources agree", "VERIFIED",
                RESOLVED_SITELINKS_COUNT, null, null);
        AiResponse response = new AiResponse(content, "fixture-model", 100L, LocalDateTime.now(), "SUCCESS", null, null);
        when(songRepository.findByYoutubeId(YOUTUBE_ID)).thenReturn(List.of());
        when(songRepository.save(org.mockito.ArgumentMatchers.any(Song.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        Optional<Song> resolvedSong = Optional.of(catalog().persist(YOUTUBE_ID, response.content(), null));

        assertThat(resolvedSong).isPresent();
        assertThat(resolvedSong.get().getArtists()).hasSize(3);
        assertThat(resolvedSong.get().getArtists().get(0).getRole()).isEqualTo(ArtistRole.MAIN);
        assertThat(resolvedSong.get().getArtists().get(0).getName()).isEqualTo("Elton John");
        assertThat(resolvedSong.get().getArtists().get(0).getDisplayOrder()).isZero();
        assertThat(resolvedSong.get().getArtists().get(1).getRole()).isEqualTo(ArtistRole.MAIN);
        assertThat(resolvedSong.get().getArtists().get(1).getName()).isEqualTo("Dua Lipa");
        assertThat(resolvedSong.get().getArtists().get(1).getDisplayOrder()).isEqualTo(1);
        assertThat(resolvedSong.get().getArtists().get(2).getRole()).isEqualTo(ArtistRole.FEATURED);
        assertThat(resolvedSong.get().getArtists().get(2).getName()).isEqualTo("Pnau");
        assertThat(resolvedSong.get().getArtists().get(2).getDisplayOrder()).isEqualTo(2);
    }

    @Test
    void attributesANewSongToTheGivenUser() {
        User addedBy = new User();
        addedBy.setId(9L);
        when(songRepository.findByYoutubeId(YOUTUBE_ID)).thenReturn(List.of());
        when(songRepository.save(org.mockito.ArgumentMatchers.any(Song.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        Optional<Song> resolvedSong = Optional.of(catalog().persist(YOUTUBE_ID, successResponse("VERIFIED").content(), addedBy));

        assertThat(resolvedSong).isPresent();
        assertThat(resolvedSong.get().getAddedBy()).isEqualTo(addedBy);
    }

    @Test
    void reprocessingAnAlreadyAttributedSongDoesNotReassignItToTheReprocessingUser() {
        User originalAdder = new User();
        originalAdder.setId(1L);
        User reprocessingUser = new User();
        reprocessingUser.setId(2L);
        Song existingSong = new Song();
        existingSong.setId(EXISTING_SONG_ID);
        existingSong.setYoutubeId(YOUTUBE_ID);
        existingSong.setAddedBy(originalAdder);

        when(songRepository.findByYoutubeId(YOUTUBE_ID)).thenReturn(List.of(existingSong));
        when(songRepository.save(existingSong)).thenReturn(existingSong);

        Optional<Song> resolvedSong = Optional.of(catalog().persist(YOUTUBE_ID, successResponse("VERIFIED").content(), reprocessingUser));

        assertThat(resolvedSong).isPresent();
        assertThat(resolvedSong.get().getAddedBy()).isEqualTo(originalAdder);
    }
}
