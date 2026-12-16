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
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.Semaphore;

@Service
@Transactional(readOnly = true)
public class ExportService {
    private static final int MAX_SONGS_PER_EXPORT = 500;
    private static final String EXPORT_BUSY_MESSAGE = "Too many exports are running, try again shortly";

    private final PlaylistRepository playlistRepository;
    private final PlaylistAccessService playlistAccessService;
    private final Semaphore renderPermits;

    public ExportService(
            PlaylistRepository playlistRepository,
            PlaylistAccessService playlistAccessService,
            @Value("${export.max-concurrent-renders}") int maxConcurrentRenders) {
        this.playlistRepository = playlistRepository;
        this.playlistAccessService = playlistAccessService;
        this.renderPermits = new Semaphore(maxConcurrentRenders);
    }

    private enum PageContent {
        INFO, QR, DUPLEX
    }

    private byte[] buildPdf(List<Song> songs, PaperSize paperSize, PageContent pageContent) throws IOException {
        PDDocument document = new PDDocument();

        List<List<Song>> chunks = new ArrayList<>();
        int pageSize = paperSize.cardsPerPage(CardGenerator.CARD_SIZE);
        for (int i = 0; i < songs.size(); i += pageSize) {
            chunks.add(songs.subList(i, Math.min(i + pageSize, songs.size())));
        }

        if (pageContent == PageContent.QR) Collections.reverse(chunks);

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
        document.close();

        return outputStream.toByteArray();
    }

    private void addImagePage(PDDocument document, BufferedImage image) throws IOException {
        PDPage page = new PDPage(new PDRectangle(
                image.getWidth() * 72f / 300f,
                image.getHeight() * 72f / 300f
        ));
        document.addPage(page);

        PDImageXObject pdImage = LosslessFactory.createFromImage(document, image);

        PDPageContentStream contentStream = new PDPageContentStream(document, page);
        contentStream.drawImage(pdImage, 0, 0, page.getMediaBox().getWidth(), page.getMediaBox().getHeight());
        contentStream.close();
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

    private byte[] renderPdf(Long playlistId, PaperSize paperSize, PageContent pageContent) {
        List<Song> songs = getValidatedSongs(playlistId);
        if (!renderPermits.tryAcquire()) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, EXPORT_BUSY_MESSAGE);
        }
        try {
            return buildPdf(songs, paperSize, pageContent);
        } catch (Exception exception) {
            throw new RuntimeException("Failed to generate PDF: " + exception.getMessage());
        } finally {
            renderPermits.release();
        }
    }

    private List<Song> getValidatedSongs(Long playlistId) {
        Playlist playlist = playlistRepository.findById(playlistId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.PLAYLIST, playlistId));

        playlistAccessService.requireRead(playlist, SecurityUtils.getCurrentUser());

        List<Song> songs = playlist.getSongs();

        if (songs.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Playlist has no songs to generate PDF for");
        }
        if (songs.size() > MAX_SONGS_PER_EXPORT) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Playlist has more than " + MAX_SONGS_PER_EXPORT + " songs, too many to export at once");
        }
        return songs;
    }
}
