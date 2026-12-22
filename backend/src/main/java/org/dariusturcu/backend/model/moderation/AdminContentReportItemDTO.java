package org.dariusturcu.backend.model.moderation;

import jakarta.validation.constraints.NotNull;

import java.time.Instant;
import java.util.List;

/**
 * One reported target with its open reports. The label and detail are the text as it was reported.
 * Reporter identity is not part of the item.
 */
public record AdminContentReportItemDTO(
        @NotNull
        ContentReportTargetType targetType,
        @NotNull
        Long targetId,
        @NotNull
        String label,
        String detail,
        // The current owner of a playlist or author of a chat message.
        String ownerUsername,
        // False once the playlist, account, or message no longer exists.
        @NotNull
        boolean targetExists,
        // The account behind the content: the reported account, playlist owner, or message author.
        Long accountId,
        @NotNull
        boolean accountSuspended,
        @NotNull
        boolean accountChatMuted,
        // Current pictures of a reported account.
        @NotNull
        List<String> pictureUrls,
        @NotNull
        Instant oldestReportAt,
        @NotNull
        List<ContentReportEntryDTO> reports) {
}
