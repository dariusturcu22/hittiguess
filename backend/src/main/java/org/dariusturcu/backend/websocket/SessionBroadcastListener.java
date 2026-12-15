package org.dariusturcu.backend.websocket;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;
import tools.jackson.databind.ObjectMapper;

// Forwards SessionBroadcastEvent payloads to session STOMP topics.
@Component
@RequiredArgsConstructor
@Slf4j
public class SessionBroadcastListener {

    private final SimpMessagingTemplate messagingTemplate;
    private final ObjectMapper objectMapper;

    // Runs after commit so client refetches observe committed state.
    @TransactionalEventListener(fallbackExecution = true)
    public void onSessionBroadcastEvent(SessionBroadcastEvent event) {
        Long sessionId = event.sessionId();
        String destination = event.type() == SessionEventType.SESSION_ENDED
                ? SessionDestinations.endedTopic(sessionId)
                : SessionDestinations.roundTopic(sessionId);

        messagingTemplate.convertAndSend(destination, objectMapper.writeValueAsString(event));
        log.info("sessionEvent type={} sessionId={}", event.type(), sessionId);
    }

    @TransactionalEventListener(fallbackExecution = true)
    public void onGuessResultEvent(GuessResultEvent event) {
        messagingTemplate.convertAndSendToUser(event.username(), SessionDestinations.guessResultQueue(event.sessionId()),
                objectMapper.writeValueAsString(event.result()));
    }
}
