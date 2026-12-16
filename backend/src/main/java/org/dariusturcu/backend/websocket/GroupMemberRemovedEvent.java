package org.dariusturcu.backend.websocket;

// Published when an admin removes a member, so the removed user's sockets can be closed
// once the removal commits.
public record GroupMemberRemovedEvent(Long groupId, Long removedUserId) {
}
