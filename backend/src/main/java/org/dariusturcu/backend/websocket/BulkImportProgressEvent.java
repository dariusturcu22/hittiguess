package org.dariusturcu.backend.websocket;

// Per-video bulk-import progress event delivered to username's STOMP queue.
public record BulkImportProgressEvent(String username, String importJobId, String youtubeId,
                                      BulkImportProgressOutcome outcome) {
}
