package org.dariusturcu.backend.model.group;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

// A player's own share status, reported by their browser during the audio check or while
// a game runs. CANNOT_SHARE is refused: the browser capability report decides it.
public record AudioCheckStatusRequest(
        @NotNull AudioCheckStatus status,
        @Size(max = MAX_CAPTURE_ID_LENGTH, message = "Capture ID must be at most " + MAX_CAPTURE_ID_LENGTH + " characters") String captureId) {

    public static final int MAX_CAPTURE_ID_LENGTH = 128;

    public AudioCheckStatusRequest(AudioCheckStatus status) {
        this(status, null);
    }

    public String normalizedCaptureId() {
        return normalizeCaptureId(captureId);
    }

    public static String normalizeCaptureId(String captureId) {
        if (captureId == null) {
            return null;
        }
        String trimmed = captureId.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
