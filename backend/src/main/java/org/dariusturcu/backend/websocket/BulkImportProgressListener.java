package org.dariusturcu.backend.websocket;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.event.EventListener;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

// Forwards BulkImportProgressEvent to the submitting user's STOMP queue.
// Serializes to JSON directly because the simple STOMP broker lacks a Jackson converter.
@Component
@RequiredArgsConstructor
@Slf4j
public class BulkImportProgressListener {

    private final SimpMessagingTemplate messagingTemplate;
    private final ObjectMapper objectMapper;

    @EventListener
    public void onBulkImportProgressEvent(BulkImportProgressEvent event) {
        messagingTemplate.convertAndSendToUser(
                event.username(), BulkImportDestinations.progressQueue(), objectMapper.writeValueAsString(event));
        log.info("bulkImportProgress username={} youtubeId={} outcome={}",
                event.username(), event.youtubeId(), event.outcome());
    }
}
