package org.dariusturcu.backend.service;

import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.model.playlist.Playlist;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.PlaylistRepository;
import org.dariusturcu.backend.security.util.SecurityUtils;
import org.dariusturcu.backend.util.CardGenerator;
import org.dariusturcu.backend.util.CardGenerator;
import org.dariusturcu.backend.util.PaperSize;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.web.server.ResponseStatusException;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.MockedConstruction;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.mockito.junit.jupiter.MockitoExtension;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.function.BiFunction;
import java.util.stream.IntStream;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;

@ExtendWith(MockitoExtension.class)
class ExportServiceTest {

    private static final Long PLAYLIST_ID = 7L;
    private static final int RENDER_PERMITS = 2;
    private static final long AWAIT_SECONDS = 30;

    @Mock
    private PlaylistRepository playlistRepository;
    @Mock
    private PlaylistAccessService playlistAccessService;
    @Mock
    private PlatformTransactionManager transactionManager;

    private ExportService service() {
        return new ExportService(playlistRepository, playlistAccessService, transactionManager, RENDER_PERMITS);
    }

    private static Song songWithTitle(String title) {
        Song song = new Song();
        song.setTitle(title);
        song.setReleaseYear(2000);
        song.setYoutubeId("video-" + title);
        return song;
    }

    private Playlist playlistWithSongs(Song... songs) {
        Playlist playlist = new Playlist();
        playlist.setId(PLAYLIST_ID);
        for (Song song : songs) {
            playlist.getSongs().add(song);
        }
        Mockito.lenient().when(playlistRepository.countSongs(PLAYLIST_ID)).thenReturn((long) songs.length);
        Mockito.lenient().when(playlistRepository.findSongsWithArtists(PLAYLIST_ID)).thenReturn(playlist.getSongs());
        return playlist;
    }

    private static byte[] exportWithUser(ExportService exportService, Playlist playlist,
                                         BiFunction<ExportService, Long, byte[]> export) {
        User user = new User();
        user.setId(11L);
        try (MockedStatic<SecurityUtils> security = Mockito.mockStatic(SecurityUtils.class)) {
            security.when(SecurityUtils::getCurrentUser).thenReturn(user);
            return export.apply(exportService, PLAYLIST_ID);
        }
    }

    @Test
    void infoPdfStartsWithThePdfMagicBytes() {
        Playlist playlist = playlistWithSongs(songWithTitle("One"), songWithTitle("Two"));
        Mockito.when(playlistRepository.findById(PLAYLIST_ID)).thenReturn(Optional.of(playlist));

        byte[] pdf = exportWithUser(service(), playlist,
                (exportService, playlistId) -> exportService.generateInfoPdf(playlistId, PaperSize.A4));

        assertThat(pdf).isNotEmpty();
        assertThat(new String(pdf, 0, 5, StandardCharsets.US_ASCII)).isEqualTo("%PDF-");
    }

    @Test
    void qrPdfRendersOnEveryPaperSize() {
        Playlist playlist = playlistWithSongs(songWithTitle("One"));
        Mockito.when(playlistRepository.findById(PLAYLIST_ID)).thenReturn(Optional.of(playlist));

        for (PaperSize paperSize : PaperSize.values()) {
            byte[] pdf = exportWithUser(service(), playlist,
                    (exportService, playlistId) -> exportService.generateQrPdf(playlistId, paperSize));
            assertThat(pdf).isNotEmpty();
        }
    }

    @Test
    void duplexPdfRendersOnEveryPaperSize() {
        Playlist playlist = playlistWithSongs(songWithTitle("One"));
        Mockito.when(playlistRepository.findById(PLAYLIST_ID)).thenReturn(Optional.of(playlist));

        for (PaperSize paperSize : PaperSize.values()) {
            byte[] pdf = exportWithUser(service(), playlist,
                    (exportService, playlistId) -> exportService.generateDuplexPdf(playlistId, paperSize));
            assertThat(pdf).isNotEmpty();
            assertThat(new String(pdf, 0, 5, StandardCharsets.US_ASCII)).isEqualTo("%PDF-");
        }
    }

    @Test
    void duplexPdfInterleavesOneQrPagePerInfoPage() throws Exception {
        Playlist playlist = playlistWithSongs(songWithTitle("One"), songWithTitle("Two"));
        Mockito.when(playlistRepository.findById(PLAYLIST_ID)).thenReturn(Optional.of(playlist));

        byte[] duplex = exportWithUser(service(), playlist,
                (exportService, playlistId) -> exportService.generateDuplexPdf(playlistId, PaperSize.A4));
        byte[] info = exportWithUser(service(), playlist,
                (exportService, playlistId) -> exportService.generateInfoPdf(playlistId, PaperSize.A4));

        try (PDDocument duplexDocument = Loader.loadPDF(duplex);
             PDDocument infoDocument = Loader.loadPDF(info)) {
            assertThat(duplexDocument.getNumberOfPages()).isEqualTo(infoDocument.getNumberOfPages() * 2);
        }
    }

    @Test
    void emptyPlaylistIsRejectedBeforeRendering() {
        Playlist playlist = playlistWithSongs();
        Mockito.when(playlistRepository.findById(PLAYLIST_ID)).thenReturn(Optional.of(playlist));

        assertThatThrownBy(() -> exportWithUser(service(), playlist,
                (exportService, playlistId) -> exportService.generateInfoPdf(playlistId, PaperSize.A4)))
                .isInstanceOf(RuntimeException.class)
                .hasMessageContaining("no songs");
    }

    @Test
    void aPlaylistOverTheExportLimitIsRejectedWithoutLoadingItsSongs() {
        Playlist playlist = playlistWithSongs(songWithTitle("One"));
        Mockito.when(playlistRepository.findById(PLAYLIST_ID)).thenReturn(Optional.of(playlist));
        Mockito.when(playlistRepository.countSongs(PLAYLIST_ID)).thenReturn(501L);

        assertThatThrownBy(() -> exportWithUser(service(), playlist,
                (exportService, playlistId) -> exportService.generateInfoPdf(playlistId, PaperSize.A4)))
                .hasMessageContaining("too many to export");

        verify(playlistRepository, Mockito.never()).findSongsWithArtists(PLAYLIST_ID);
    }

    @Test
    void missingPlaylistRaisesNotFound() {
        Mockito.when(playlistRepository.findById(PLAYLIST_ID)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> exportWithUser(service(), playlistWithSongs(songWithTitle("One")),
                (exportService, playlistId) -> exportService.generateQrPdf(playlistId, PaperSize.LETTER)))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void readAccessIsCheckedBeforeExport() {
        Playlist playlist = playlistWithSongs(songWithTitle("One"));
        Mockito.when(playlistRepository.findById(PLAYLIST_ID)).thenReturn(Optional.of(playlist));

        exportWithUser(service(), playlist,
                (exportService, playlistId) -> exportService.generateInfoPdf(playlistId, PaperSize.A4));

        verify(playlistAccessService).requireRead(any(Playlist.class), any(User.class));
    }

    @Test
    void readAccessIsCheckedBeforeDuplexExportTheSameAsTheOtherTwoOutputs() {
        Playlist playlist = playlistWithSongs(songWithTitle("One"));
        Mockito.when(playlistRepository.findById(PLAYLIST_ID)).thenReturn(Optional.of(playlist));

        exportWithUser(service(), playlist,
                (exportService, playlistId) -> exportService.generateDuplexPdf(playlistId, PaperSize.A4));

        verify(playlistAccessService).requireRead(any(Playlist.class), any(User.class));
    }

    @Test
    void anExportOverTheConcurrencyLimitIsRefusedAndTheLimitFreesWhenARenderEnds() throws Exception {
        CountDownLatch renderStarted = new CountDownLatch(1);
        CountDownLatch releaseRender = new CountDownLatch(1);
        Song blockingSong = new Song() {
            @Override
            public String getTitle() {
                renderStarted.countDown();
                awaitQuietly(releaseRender);
                return "Blocking";
            }
        };
        blockingSong.setReleaseYear(2000);
        blockingSong.setYoutubeId("video-blocking");
        Playlist blockingPlaylist = playlistWithSongs(blockingSong);
        Playlist quickPlaylist = playlistWithSongs(songWithTitle("Quick"));
        Mockito.when(playlistRepository.findById(PLAYLIST_ID))
                .thenReturn(Optional.of(blockingPlaylist), Optional.of(quickPlaylist), Optional.of(quickPlaylist));
        ExportService limitedService = new ExportService(playlistRepository, playlistAccessService, transactionManager, 1);
        Mockito.when(playlistRepository.countSongs(PLAYLIST_ID)).thenReturn(1L);
        Mockito.when(playlistRepository.findSongsWithArtists(PLAYLIST_ID))
                .thenReturn(blockingPlaylist.getSongs(), quickPlaylist.getSongs());
        ExecutorService executor = Executors.newSingleThreadExecutor();

        try {
            Future<byte[]> runningExport = executor.submit(() -> exportWithUser(limitedService, blockingPlaylist,
                    (exportService, playlistId) -> exportService.generateInfoPdf(playlistId, PaperSize.A4)));
            assertThat(renderStarted.await(AWAIT_SECONDS, TimeUnit.SECONDS)).isTrue();

            assertThatThrownBy(() -> exportWithUser(limitedService, quickPlaylist,
                    (exportService, playlistId) -> exportService.generateInfoPdf(playlistId, PaperSize.A4)))
                    .isInstanceOfSatisfying(ResponseStatusException.class,
                            exception -> assertThat(exception.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS));

            // The refused export loads no songs.
            verify(playlistRepository).findSongsWithArtists(PLAYLIST_ID);
            releaseRender.countDown();
            assertThat(runningExport.get(AWAIT_SECONDS, TimeUnit.SECONDS)).isNotEmpty();
        } finally {
            releaseRender.countDown();
            executor.shutdownNow();
        }

        byte[] laterExport = exportWithUser(limitedService, quickPlaylist,
                (exportService, playlistId) -> exportService.generateInfoPdf(playlistId, PaperSize.A4));
        assertThat(laterExport).isNotEmpty();
    }

    @Test
    void aFailedRenderClosesTheDocumentKeepsTheCauseAndFreesThePermit() {
        Playlist playlist = playlistWithSongs(songWithTitle("One"));
        Mockito.when(playlistRepository.findById(PLAYLIST_ID)).thenReturn(Optional.of(playlist));
        ExportService limitedService = new ExportService(playlistRepository, playlistAccessService, transactionManager, 1);
        IllegalStateException renderFailure = new IllegalStateException("render failed");

        try (MockedConstruction<PDDocument> documents = Mockito.mockConstruction(PDDocument.class);
             MockedStatic<CardGenerator> cards = Mockito.mockStatic(CardGenerator.class)) {
            cards.when(() -> CardGenerator.generateInfoPage(any(), any())).thenThrow(renderFailure);

            assertThatThrownBy(() -> exportWithUser(limitedService, playlist,
                    (exportService, playlistId) -> exportService.generateInfoPdf(playlistId, PaperSize.A4)))
                    .isSameAs(renderFailure);

            assertThat(documents.constructed()).singleElement()
                    .satisfies(document -> verify(document).close());
        }

        byte[] laterExport = exportWithUser(limitedService, playlist,
                (exportService, playlistId) -> exportService.generateInfoPdf(playlistId, PaperSize.A4));
        assertThat(laterExport).isNotEmpty();
    }

    private static void awaitQuietly(CountDownLatch latch) {
        try {
            latch.await(AWAIT_SECONDS, TimeUnit.SECONDS);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
        }
    }

    private static Song songWithNoYear(String title) {
        Song song = songWithTitle(title);
        song.setReleaseYear(Song.NO_RELEASE_YEAR);
        return song;
    }

    @Test
    void songsWithNoYearAreLeftOutOfThePrintedCards() throws Exception {
        Song[] songs = Stream.concat(
                        Stream.of(songWithTitle("One")),
                        IntStream.range(0, PaperSize.A4.cardsPerPage(CardGenerator.CARD_SIZE))
                                .mapToObj(songIndex -> songWithNoYear("Yearless " + songIndex)))
                .toArray(Song[]::new);
        Playlist playlist = playlistWithSongs(songs);
        Mockito.when(playlistRepository.findById(PLAYLIST_ID)).thenReturn(Optional.of(playlist));

        byte[] pdf = exportWithUser(service(), playlist,
                (exportService, playlistId) -> exportService.generateInfoPdf(playlistId, PaperSize.A4));

        try (PDDocument document = Loader.loadPDF(pdf)) {
            assertThat(document.getNumberOfPages()).isEqualTo(1);
        }
    }

    @Test
    void aPlaylistWithOnlyYearlessSongsIsRejected() {
        Playlist playlist = playlistWithSongs(songWithNoYear("One"));
        Mockito.when(playlistRepository.findById(PLAYLIST_ID)).thenReturn(Optional.of(playlist));

        assertThatThrownBy(() -> exportWithUser(service(), playlist,
                (exportService, playlistId) -> exportService.generateInfoPdf(playlistId, PaperSize.A4)))
                .hasMessageContaining("no songs with a release year");
    }
}
