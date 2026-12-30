package org.dariusturcu.backend.model.group;

import java.time.Instant;

// The message payload broadcast over the group's chat topic and returned from history.
// Carries the sender's per-group display name, the same identity boundary MemberDTO draws.
// A sender who left the group has no such name, so the account name and picture are used.
public record ChatMessageDTO(
        Long id,
        Long groupId,
        Long senderId,
        String senderDisplayName,
        String content,
        Instant createdAt,
        String senderAvatarUrl) {
}
