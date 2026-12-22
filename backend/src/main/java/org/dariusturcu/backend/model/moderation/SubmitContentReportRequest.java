package org.dariusturcu.backend.model.moderation;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record SubmitContentReportRequest(
        @NotBlank
        @Size(max = SubmitContentReportRequest.MAX_MESSAGE_LENGTH)
        String message) {

    public static final int MAX_MESSAGE_LENGTH = 1000;
}
