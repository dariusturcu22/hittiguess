package org.dariusturcu.backend.model.user;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

// readyMadePicture is required for READY_MADE and ignored for the other sources.
public record ChoosePictureRequest(
        @NotNull PictureSource source,
        @Size(max = MAX_PICTURE_ID_LENGTH) String readyMadePicture) {

    private static final int MAX_PICTURE_ID_LENGTH = 32;
}
