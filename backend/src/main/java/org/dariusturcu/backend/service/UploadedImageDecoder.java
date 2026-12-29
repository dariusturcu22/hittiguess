package org.dariusturcu.backend.service;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;
import java.util.Iterator;

final class UploadedImageDecoder {

    private static final int FIRST_IMAGE_INDEX = 0;

    private UploadedImageDecoder() {
    }

    // Checks declared dimensions before decoding pixels to reject huge canvases early.
    static BufferedImage decode(byte[] upload, int maximumDimensionPixels, String tooLargeMessage) {
        try (ImageInputStream imageInput = ImageIO.createImageInputStream(new ByteArrayInputStream(upload))) {
            Iterator<ImageReader> readers = imageInput == null ? Collections.emptyIterator() : ImageIO.getImageReaders(imageInput);
            if (!readers.hasNext()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Upload is not a decodable image");
            }
            ImageReader reader = readers.next();
            try {
                reader.setInput(imageInput, true, true);
                int width = reader.getWidth(FIRST_IMAGE_INDEX);
                int height = reader.getHeight(FIRST_IMAGE_INDEX);
                if (width <= 0 || height <= 0) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Image has invalid dimensions");
                }
                if (width > maximumDimensionPixels || height > maximumDimensionPixels) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, tooLargeMessage);
                }
                return reader.read(FIRST_IMAGE_INDEX);
            } finally {
                reader.dispose();
            }
        } catch (ResponseStatusException refusal) {
            throw refusal;
        } catch (IOException | RuntimeException failure) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Upload is not a decodable image", failure);
        }
    }
}
