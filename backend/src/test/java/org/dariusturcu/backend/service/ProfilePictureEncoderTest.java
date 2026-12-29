package org.dariusturcu.backend.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.web.server.ResponseStatusException;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;

class ProfilePictureEncoderTest {

    private static final int JPEG_COLOR_TOLERANCE = 12;
    private static final int JPEG_START_MARKER_LENGTH = 2;
    private static final byte[] CAMERA_METADATA = "Exif\0\0secret-location".getBytes(StandardCharsets.ISO_8859_1);
    private static final byte[] APP1_MARKER = {(byte) 0xFF, (byte) 0xE1};
    private static final int SEGMENT_LENGTH_BYTES = 2;

    private final ProfilePictureEncoder encoder = new ProfilePictureEncoder();

    private static byte[] write(BufferedImage image, String format) throws IOException {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        ImageIO.write(image, format, output);
        return output.toByteArray();
    }

    // Blue on the left and right edges with a red centre square.
    private static BufferedImage wideImage(int width, int height) {
        BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D graphics = image.createGraphics();
        graphics.setColor(Color.BLUE);
        graphics.fillRect(0, 0, width, height);
        graphics.setColor(Color.RED);
        graphics.fillRect((width - height) / 2, 0, height, height);
        graphics.dispose();
        return image;
    }

    private static byte[] withCameraMetadata(byte[] jpeg) {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        int segmentLength = CAMERA_METADATA.length + SEGMENT_LENGTH_BYTES;
        output.write(jpeg, 0, JPEG_START_MARKER_LENGTH);
        output.writeBytes(APP1_MARKER);
        output.write(segmentLength >> Byte.SIZE);
        output.write(segmentLength);
        output.writeBytes(CAMERA_METADATA);
        output.write(jpeg, JPEG_START_MARKER_LENGTH, jpeg.length - JPEG_START_MARKER_LENGTH);
        return output.toByteArray();
    }

    @ParameterizedTest
    @CsvSource({"512, 512, 512", "1024, 700, 512", "300, 200, 200", "64, 64, 64"})
    void anUploadBecomesASquareJpegThatIsNeverEnlarged(int width, int height, int expectedSize) throws IOException {
        byte[] encoded = encoder.encode(write(new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB), "png"));

        BufferedImage stored = ImageIO.read(new ByteArrayInputStream(encoded));
        assertThat(stored.getWidth()).isEqualTo(expectedSize);
        assertThat(stored.getHeight()).isEqualTo(expectedSize);
        assertThat(encoded).startsWith(0xFF, 0xD8);
    }

    @Test
    void theCropKeepsTheCentre() throws IOException {
        byte[] encoded = encoder.encode(write(wideImage(900, 500), "png"));

        BufferedImage stored = ImageIO.read(new ByteArrayInputStream(encoded));
        for (int column : new int[]{stored.getWidth() / 10, stored.getWidth() / 2, stored.getWidth() * 9 / 10}) {
            assertThat(new Color(stored.getRGB(column, stored.getHeight() / 2)).getRed())
                    .isCloseTo(Color.RED.getRed(), within(JPEG_COLOR_TOLERANCE));
        }
    }

    @Test
    void transparentPixelsBecomeWhite() throws IOException {
        byte[] encoded = encoder.encode(write(new BufferedImage(100, 100, BufferedImage.TYPE_INT_ARGB), "png"));

        Color stored = new Color(ImageIO.read(new ByteArrayInputStream(encoded)).getRGB(50, 50));
        assertThat(stored.getGreen()).isCloseTo(Color.WHITE.getGreen(), within(JPEG_COLOR_TOLERANCE));
    }

    @Test
    void cameraMetadataIsRemoved() throws IOException {
        byte[] upload = withCameraMetadata(write(wideImage(600, 512), "jpeg"));
        assertThat(new String(upload, StandardCharsets.ISO_8859_1)).contains("secret-location");

        byte[] encoded = encoder.encode(upload);

        assertThat(new String(encoded, StandardCharsets.ISO_8859_1)).doesNotContain("Exif").doesNotContain("secret-location");
    }

    @Test
    void unusableUploadsAreRefused() throws IOException {
        int oversizedDimension = ProfilePictureEncoder.MAX_UPLOAD_DIMENSION_PIXELS + 1;
        byte[] oversizedImage = write(new BufferedImage(oversizedDimension, 10, BufferedImage.TYPE_INT_RGB), "png");

        assertThatThrownBy(() -> encoder.encode(oversizedImage))
                .isInstanceOf(ResponseStatusException.class).hasMessageContaining("profile picture size");
        assertThatThrownBy(() -> encoder.encode("not an image".getBytes(StandardCharsets.UTF_8)))
                .isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> encoder.encode(new byte[0])).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> encoder.encode(new byte[ProfilePictureEncoder.MAX_UPLOAD_BYTES + 1]))
                .isInstanceOf(ResponseStatusException.class);
    }
}
