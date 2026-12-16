package org.dariusturcu.backend.pipeline;

import org.dariusturcu.backend.model.admin.UpdateCatalogSongRequest;
import org.dariusturcu.backend.model.song.VerificationStatus;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import tools.jackson.databind.json.JsonMapper;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

// A song row with null columns is handled as data, never unboxed.
class AdminSongPipelineServiceCatalogRowTest {
    private static final long SONG_ID = 7;

    private final JdbcTemplate core = mock(JdbcTemplate.class);
    private final PipelineJobService engine = mock(PipelineJobService.class);
    private final AdminSongPipelineService service = new AdminSongPipelineService(core, mock(PipelineJobRepository.class),
            engine, mock(AdminPipelineService.class), JsonMapper.builder().build());

    private void songWithoutYearOrVideo() {
        var row = new AdminSongPipelineService.CatalogSongRow(null, null, VerificationStatus.UNVERIFIED.name());
        when(core.query(anyString(), any(RowMapper.class), eq(SONG_ID))).thenReturn(List.of(row));
    }

    @Test
    void verifyingASongWithoutAReleaseYearIsRejected() {
        songWithoutYearOrVideo();

        assertThatThrownBy(() -> service.update(SONG_ID, new UpdateCatalogSongRequest(null, VerificationStatus.VERIFIED)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("A verified song needs a release year");
    }

    @Test
    void changingOnlyTheStatusKeepsAMissingReleaseYear() {
        songWithoutYearOrVideo();

        var result = service.update(SONG_ID, new UpdateCatalogSongRequest(null, VerificationStatus.UNVERIFIED));

        assertThat(result.affected()).isEqualTo(1);
        verify(core).update(contains("UPDATE songs SET release_year = ?"), isNull(),
                eq(VerificationStatus.UNVERIFIED.name()), eq(SONG_ID));
    }

    @Test
    void deletingASongWithoutAVideoSucceeds() {
        songWithoutYearOrVideo();

        assertThat(service.delete(SONG_ID).affected()).isEqualTo(1);
    }
}
