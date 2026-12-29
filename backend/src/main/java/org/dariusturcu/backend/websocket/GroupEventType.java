package org.dariusturcu.backend.websocket;

// The kinds of group-side state change GroupService publishes as a GroupBroadcastEvent.
// SETTINGS_CHANGED routes to the settings topic, VOICE_PRESENCE_CHANGED routes to the
// voice topic, every other type routes to the membership topic, see
// GroupBroadcastListener.
public enum GroupEventType {
    MEMBER_JOINED,
    MEMBER_LEFT,
    MEMBER_REMOVED,
    MEMBER_CONNECTION_CHANGED,
    MEMBER_PICTURE_CHANGED,
    MEMBER_NAME_CHANGED,
    ADMIN_CHANGED,
    SETTINGS_CHANGED,
    GAME_SESSION_STARTED,
    GAME_SESSION_ENDED,
    AUDIO_CHECK_STARTED,
    AUDIO_CHECK_UPDATED,
    AUDIO_CHECK_CANCELLED,
    VOICE_PRESENCE_CHANGED
}
