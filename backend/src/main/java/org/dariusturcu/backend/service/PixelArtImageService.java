package org.dariusturcu.backend.service;

import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.model.playlist.Playlist;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.PlaylistRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import javax.imageio.ImageIO;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;

/** Validates and normalizes pixel-art image uploads to PNG bytes within the pixel grid. */
@Service
@RequiredArgsConstructor
@Transactional
public class PixelArtImageService {

    public static final int MAX_IMAGE_DIMENSION_PIXELS = 64;
    public static final int MAX_UPLOAD_BYTES = 256_000;
    private static final String PNG_FORMAT = "png";

    private final PlaylistRepository playlistRepository;
    private final PlaylistAccessService playlistAccessService;

    public void storePlaylistCover(Long playlistId, byte[] upload, User currentUser) {
        Playlist playlist = playlistRepository.findById(playlistId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Playlist not found"));
        playlistAccessService.requireWrite(playlist, currentUser);
        playlist.setCoverImage(normalizeToPixelPng(upload));
        playlistRepository.save(playlist);
    }

    @Transactional(readOnly = true)
    public byte[] readPlaylistCover(Long playlistId, User currentUser) {
        Playlist playlist = playlistRepository.findById(playlistId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Playlist not found"));
        playlistAccessService.requireRead(playlist, currentUser);
        byte[] coverImage = playlist.getCoverImage();
        if (coverImage == null || coverImage.length == 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Playlist has no custom cover");
        }
        return coverImage;
    }

    public byte[] normalizeToPixelPng(byte[] upload) {
        if (upload == null || upload.length == 0 || upload.length > MAX_UPLOAD_BYTES) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Image upload is empty or too large");
        }
        BufferedImage decoded = UploadedImageDecoder.decode(upload, MAX_IMAGE_DIMENSION_PIXELS,
                "Image exceeds the pixel-art size");
        BufferedImage normalized = new BufferedImage(
                decoded.getWidth(), decoded.getHeight(), BufferedImage.TYPE_INT_ARGB);
        Graphics2D graphics = normalized.createGraphics();
        try {
            graphics.drawImage(decoded, 0, 0, null);
        } finally {
            graphics.dispose();
        }
        try (ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            ImageIO.write(normalized, PNG_FORMAT, output);
            return output.toByteArray();
        } catch (IOException failure) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Image could not be stored", failure);
        }
    }
}
