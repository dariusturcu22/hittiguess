package org.dariusturcu.backend.websocket;

// Private messages are addressed by username, so the open sockets of the user must sign in again under the new one.
public record UsernameChangedEvent(Long userId) {
}
