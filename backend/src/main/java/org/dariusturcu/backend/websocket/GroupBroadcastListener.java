package org.dariusturcu.backend.websocket;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;
import tools.jackson.databind.ObjectMapper;

// Broadcasts GroupBroadcastEvent snapshots to group STOMP topics.
// Serializes to JSON directly because the simple STOMP broker lacks a Jackson converter.
@Component
@RequiredArgsConstructor
@Slf4j
public class GroupBroadcastListener {

    private final SimpMessagingTemplate messagingTemplate;
    private final ObjectMapper objectMapper;

    // Runs after commit so client refetches observe committed state.
    @TransactionalEventListener(fallbackExecution = true)
    public void onGroupBroadcastEvent(GroupBroadcastEvent event) {
        Long groupId = event.group().id();
        String destination = resolveDestination(event.type(), groupId);

        messagingTemplate.convertAndSend(destination, objectMapper.writeValueAsString(event));
        log.info("groupEvent type={} groupId={}", event.type(), groupId);
    }

    private String resolveDestination(GroupEventType type, Long groupId) {
        return switch (type) {
            case SETTINGS_CHANGED -> GroupDestinations.settingsTopic(groupId);
            case VOICE_PRESENCE_CHANGED -> GroupDestinations.voiceTopic(groupId);
            default -> GroupDestinations.membershipTopic(groupId);
        };
    }
}
