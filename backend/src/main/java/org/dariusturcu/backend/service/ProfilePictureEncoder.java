package org.dariusturcu.backend.service;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageOutputStream;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;

/**
 * Turns an upload into a square JPEG. Only pixels are copied, so camera data and location never
 * reach the database. The browser applies the EXIF rotation before it uploads.
 */
@Component
public class ProfilePictureEncoder {

    public static final int MAX_UPLOAD_BYTES = 512_000;
    public static final int MAX_UPLOAD_DIMENSION_PIXELS = 1024;
    public static final int STORED_SIZE_PIXELS = 512;
    private static final String JPEG_FORMAT = "jpeg";
    private static final float JPEG_QUALITY = 0.88f;

    public byte[] encode(byte[] upload) {
        if (upload == null || upload.length == 0 || upload.length > MAX_UPLOAD_BYTES) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Image upload is empty or too large");
        }
        BufferedImage decoded = UploadedImageDecoder.decode(upload, MAX_UPLOAD_DIMENSION_PIXELS,
                "Image exceeds the profile picture size");
        try {
            return writeJpeg(cropToSquare(decoded));
        } catch (IOException failure) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Image could not be stored", failure);
        }
    }

    private BufferedImage cropToSquare(BufferedImage source) {
        int croppedSize = Math.min(source.getWidth(), source.getHeight());
        int left = (source.getWidth() - croppedSize) / 2;
        int top = (source.getHeight() - croppedSize) / 2;
        int storedSize = Math.min(croppedSize, STORED_SIZE_PIXELS);
        BufferedImage square = new BufferedImage(storedSize, storedSize, BufferedImage.TYPE_INT_RGB);
        Graphics2D graphics = square.createGraphics();
        try {
            graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            graphics.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
            // JPEG has no transparency.
            graphics.drawImage(source, 0, 0, storedSize, storedSize,
                    left, top, left + croppedSize, top + croppedSize, Color.WHITE, null);
        } finally {
            graphics.dispose();
        }
        return square;
    }

    private byte[] writeJpeg(BufferedImage image) throws IOException {
        ImageWriter writer = ImageIO.getImageWritersByFormatName(JPEG_FORMAT).next();
        try (ByteArrayOutputStream output = new ByteArrayOutputStream();
             ImageOutputStream imageOutput = ImageIO.createImageOutputStream(output)) {
            ImageWriteParam parameters = writer.getDefaultWriteParam();
            parameters.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
            parameters.setCompressionQuality(JPEG_QUALITY);
            writer.setOutput(imageOutput);
            writer.write(null, new IIOImage(image, null, null), parameters);
            imageOutput.flush();
            return output.toByteArray();
        } finally {
            writer.dispose();
        }
    }
}
