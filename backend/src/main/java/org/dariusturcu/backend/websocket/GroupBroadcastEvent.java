package org.dariusturcu.backend.websocket;

import org.dariusturcu.backend.model.group.GroupDetailDTO;

// Full group snapshot event broadcast on group state changes.
public record GroupBroadcastEvent(GroupEventType type, GroupDetailDTO group) {
}
