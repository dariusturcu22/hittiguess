package org.dariusturcu.backend.service;

import org.dariusturcu.backend.websocket.GroupBroadcastEvent;
import org.dariusturcu.backend.websocket.GroupEventType;

import lombok.RequiredArgsConstructor;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

// Starts a GameSession inside the same transaction when GroupService locks the group.
@Component
@RequiredArgsConstructor
public class GameSessionStartListener {

    private final GameSessionService gameSessionService;

    @EventListener
    public void onGroupBroadcastEvent(GroupBroadcastEvent event) {
        if (event.type() == GroupEventType.GAME_SESSION_STARTED) {
            gameSessionService.startSession(event.group().id());
        }
    }
}
