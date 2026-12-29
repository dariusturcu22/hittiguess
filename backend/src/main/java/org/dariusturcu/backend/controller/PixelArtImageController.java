package org.dariusturcu.backend.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.model.user.ChoosePictureRequest;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.security.util.SecurityUtils;
import org.dariusturcu.backend.service.PixelArtImageService;
import org.dariusturcu.backend.service.ProfilePictureEncoder;
import org.dariusturcu.backend.service.UserPictureService;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.util.DigestUtils;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.time.Duration;
import java.util.Locale;
import java.util.Set;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
@Tag(name = "Pixel-art images", description = "Pixelized playlist covers, and profile pictures, stored directly in the database")
public class PixelArtImageController {

    private static final String WEBP_MEDIA_TYPE = "image/webp";
    private static final Set<String> ALLOWED_IMAGE_TYPES = Set.of(
            MediaType.IMAGE_PNG_VALUE,
            MediaType.IMAGE_JPEG_VALUE,
            WEBP_MEDIA_TYPE
    );

    // Short enough that a picture removed by an admin does not stay in browsers for long.
    private static final Duration PICTURE_CACHE_DURATION = Duration.ofDays(1);
    private static final byte JPEG_FIRST_BYTE = (byte) 0xFF;
    private static final int BYTES_PER_KILOBYTE = 1000;

    private final PixelArtImageService pixelArtImageService;
    private final ProfilePictureEncoder profilePictureEncoder;
    private final UserPictureService userPictureService;

    public static void validateImageUpload(MultipartFile imageFile, int maximumBytes) {
        if (imageFile == null || imageFile.isEmpty() || imageFile.getSize() == 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Image upload is empty");
        }
        String contentType = imageFile.getContentType();
        if (contentType == null || !ALLOWED_IMAGE_TYPES.contains(contentType.trim().toLowerCase(Locale.ROOT))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Image upload must be a PNG, JPEG, or WebP image");
        }
        if (imageFile.getSize() > maximumBytes) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, 
                    "Image upload exceeds the " + maximumBytes / BYTES_PER_KILOBYTE + "KB size limit");
        }
    }

    @Operation(summary = "Upload a pixelized playlist cover, replacing any previous one")
    @PutMapping(value = "/playlists/{playlistId}/cover", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<Void> uploadPlaylistCover(
            @PathVariable Long playlistId,
            @RequestParam("cover") MultipartFile cover) throws IOException {
        validateImageUpload(cover, PixelArtImageService.MAX_UPLOAD_BYTES);
        User currentUser = SecurityUtils.getCurrentUser();
        pixelArtImageService.storePlaylistCover(playlistId, cover.getBytes(), currentUser);
        return ResponseEntity.ok().build();
    }

    @Operation(summary = "Read a playlist's custom cover, if it has one, must be able to read the playlist")
    @GetMapping(value = "/playlists/{playlistId}/cover", produces = MediaType.IMAGE_PNG_VALUE)
    public ResponseEntity<byte[]> readPlaylistCover(@PathVariable Long playlistId) {
        return ResponseEntity.ok(pixelArtImageService.readPlaylistCover(playlistId, SecurityUtils.getCurrentUser()));
    }

    @Operation(summary = "Upload the current user's profile picture, stored as a square JPEG")
    @PutMapping(value = "/users/me/avatar", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<Void> uploadOwnAvatar(@RequestParam("avatar") MultipartFile avatar) throws IOException {
        validateImageUpload(avatar, ProfilePictureEncoder.MAX_UPLOAD_BYTES);
        User currentUser = SecurityUtils.getCurrentUser();
        userPictureService.storePicture(currentUser.getId(), profilePictureEncoder.encode(avatar.getBytes()));
        return ResponseEntity.ok().build();
    }

    @Operation(summary = "Delete the current user's uploaded profile picture")
    @DeleteMapping("/users/me/avatar")
    public ResponseEntity<Void> deleteOwnAvatar() {
        userPictureService.deletePicture(SecurityUtils.getCurrentUser().getId());
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Choose which picture the current user shows: a ready-made one, the upload, or the Google picture")
    @PutMapping("/users/me/picture")
    public ResponseEntity<Void> chooseOwnPicture(@Valid @RequestBody ChoosePictureRequest request) {
        userPictureService.choosePicture(SecurityUtils.getCurrentUser().getId(), request);
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Read a user's custom avatar, if they have one")
    @GetMapping(value = "/users/{userId}/avatar", produces = {MediaType.IMAGE_JPEG_VALUE, MediaType.IMAGE_PNG_VALUE})
    public ResponseEntity<byte[]> readUserAvatar(
            @PathVariable Long userId,
            @RequestParam(required = false) String version) {
        byte[] picture = userPictureService.readPicture(userId);
        String currentVersion = DigestUtils.md5DigestAsHex(picture);
        CacheControl cacheControl = currentVersion.equals(version)
                ? CacheControl.maxAge(PICTURE_CACHE_DURATION).cachePrivate()
                : CacheControl.noCache().cachePrivate();
        // Pictures from before the JPEG format are stored as PNG.
        MediaType contentType = picture[0] == JPEG_FIRST_BYTE ? MediaType.IMAGE_JPEG : MediaType.IMAGE_PNG;
        return ResponseEntity.ok()
                .cacheControl(cacheControl)
                .eTag(currentVersion)
                .contentType(contentType)
                .body(picture);
    }
}
