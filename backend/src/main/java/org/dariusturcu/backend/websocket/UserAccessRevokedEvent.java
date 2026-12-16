package org.dariusturcu.backend.websocket;

// Published when an account's sessions end, so its open sockets close once the change commits.
public record UserAccessRevokedEvent(Long userId) {
}
