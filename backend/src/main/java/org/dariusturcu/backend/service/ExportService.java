package org.dariusturcu.backend.service;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.graphics.image.LosslessFactory;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.exception.ResourceType;
import org.dariusturcu.backend.model.playlist.Playlist;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.repository.PlaylistRepository;
import org.dariusturcu.backend.security.util.SecurityUtils;
import org.dariusturcu.backend.util.CardGenerator;
import org.dariusturcu.backend.util.PaperSize;
import org.dariusturcu.backend.util.QRGenerator;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.Semaphore;

@Service
public class ExportService {
    private static final int MAX_SONGS_PER_EXPORT = 500;
    private static final String PDF_FAILURE_MESSAGE = "Failed to generate PDF";
    private static final String NO_SONGS_WITH_YEAR_MESSAGE = "Playlist has no songs with a release year to print";
    private static final String EXPORT_BUSY_MESSAGE = "Too many exports are running, try again shortly";

    private final PlaylistRepository playlistRepository;
    private final PlaylistAccessService playlistAccessService;
    private final Semaphore renderPermits;
    private final TransactionTemplate readTransaction;

    public ExportService(
            PlaylistRepository playlistRepository,
            PlaylistAccessService playlistAccessService,
            PlatformTransactionManager transactionManager,
            @Value("${export.max-concurrent-renders}") int maxConcurrentRenders) {
        this.playlistRepository = playlistRepository;
        this.playlistAccessService = playlistAccessService;
        this.renderPermits = new Semaphore(maxConcurrentRenders);
        this.readTransaction = new TransactionTemplate(transactionManager);
        this.readTransaction.setReadOnly(true);
    }

    private enum PageContent {
        INFO, QR, DUPLEX
    }

    private byte[] buildPdf(List<Song> songs, PaperSize paperSize, PageContent pageContent) throws IOException {
        List<List<Song>> chunks = new ArrayList<>();
        int pageSize = paperSize.cardsPerPage(CardGenerator.CARD_SIZE);
        for (int startIndex = 0; startIndex < songs.size(); startIndex += pageSize) {
            chunks.add(songs.subList(startIndex, Math.min(startIndex + pageSize, songs.size())));
        }

        if (pageContent == PageContent.QR) Collections.reverse(chunks);

        try (PDDocument document = new PDDocument()) {
            for (List<Song> chunk : chunks) {
                switch (pageContent) {
                    case QR -> addImagePage(document, QRGenerator.generateQRPage(chunk, paperSize));
                    case DUPLEX -> {
                        addImagePage(document, CardGenerator.generateInfoPage(chunk, paperSize));
                        addImagePage(document, QRGenerator.generateQRPage(chunk, paperSize));
                    }
                    case INFO -> addImagePage(document, CardGenerator.generateInfoPage(chunk, paperSize));
                }
            }

            ByteArrayOutputStream outputStream = new ByteArrayOutputStream();
            document.save(outputStream);
            return outputStream.toByteArray();
        }
    }

    private void addImagePage(PDDocument document, BufferedImage image) throws IOException {
        PDPage page = new PDPage(new PDRectangle(
                image.getWidth() * 72f / 300f,
                image.getHeight() * 72f / 300f
        ));
        document.addPage(page);

        PDImageXObject pdImage = LosslessFactory.createFromImage(document, image);

        try (PDPageContentStream contentStream = new PDPageContentStream(document, page)) {
            contentStream.drawImage(pdImage, 0, 0, page.getMediaBox().getWidth(), page.getMediaBox().getHeight());
        }
    }

    public byte[] generateInfoPdf(Long playlistId, PaperSize paperSize) {
        return renderPdf(playlistId, paperSize, PageContent.INFO);
    }

    public byte[] generateQrPdf(Long playlistId, PaperSize paperSize) {
        return renderPdf(playlistId, paperSize, PageContent.QR);
    }

    public byte[] generateDuplexPdf(Long playlistId, PaperSize paperSize) {
        return renderPdf(playlistId, paperSize, PageContent.DUPLEX);
    }

    // Songs load only after a render permit is held, and no transaction stays open while rendering.
    private byte[] renderPdf(Long playlistId, PaperSize paperSize, PageContent pageContent) {
        readTransaction.executeWithoutResult(status -> requireExportable(playlistId));
        if (!renderPermits.tryAcquire()) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, EXPORT_BUSY_MESSAGE);
        }
        try {
            List<Song> songs = readTransaction.execute(status -> playlistRepository.findSongsWithArtists(playlistId).stream()
                    .filter(Song::hasReleaseYear)
                    .toList());
            if (songs.isEmpty()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, NO_SONGS_WITH_YEAR_MESSAGE);
            }
            return buildPdf(songs, paperSize, pageContent);
        } catch (IOException renderFailure) {
            throw new UncheckedIOException(PDF_FAILURE_MESSAGE, renderFailure);
        } finally {
            renderPermits.release();
        }
    }

    private void requireExportable(Long playlistId) {
        Playlist playlist = playlistRepository.findById(playlistId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.PLAYLIST, playlistId));

        playlistAccessService.requireRead(playlist, SecurityUtils.getCurrentUser());

        long songCount = playlistRepository.countSongs(playlistId);
        if (songCount == 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Playlist has no songs to generate PDF for");
        }
        if (songCount > MAX_SONGS_PER_EXPORT) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Playlist has more than " + MAX_SONGS_PER_EXPORT + " songs, too many to export at once");
        }
    }
}
