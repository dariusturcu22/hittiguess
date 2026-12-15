package org.dariusturcu.backend.websocket;

import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

// Per-group STOMP destinations; subscribing to the membership topic registers presence.
public final class GroupDestinations {

    private static final String GROUP_TOPIC_PREFIX = "/topic/groups/";
    private static final String GROUP_APP_PREFIX = "/app/groups/";

    private static final String MEMBERSHIP_SEGMENT = "/membership";
    private static final String SETTINGS_SEGMENT = "/settings";
    private static final String CHAT_SEGMENT = "/chat";
    private static final String VOICE_SEGMENT = "/voice";
    // Client-to-server channel for WebRTC signaling, relayed to the target user's voice signal queue.
    private static final String VOICE_SIGNAL_SEGMENT = "/voice/signal";
    // Reserved client-to-server channel for socket-driven admin actions.
    private static final String ADMIN_ACTIONS_SEGMENT = "/admin";

    private static final String VOICE_SIGNAL_QUEUE_PREFIX = "/queue/groups/";
    private static final String VOICE_SIGNAL_QUEUE_SEGMENT = "/voice-signal";

    private static final Pattern GROUP_TOPIC_PATTERN =
            Pattern.compile("^" + Pattern.quote(GROUP_TOPIC_PREFIX) + "(?<groupId>\\d+)/[^/]+$");
    private static final Pattern MEMBERSHIP_TOPIC_PATTERN =
            Pattern.compile("^" + Pattern.quote(GROUP_TOPIC_PREFIX) + "(?<groupId>\\d+)"
                    + Pattern.quote(MEMBERSHIP_SEGMENT) + "$");

    private GroupDestinations() {
    }

    public static String membershipTopic(Long groupId) {
        return GROUP_TOPIC_PREFIX + groupId + MEMBERSHIP_SEGMENT;
    }

    public static String settingsTopic(Long groupId) {
        return GROUP_TOPIC_PREFIX + groupId + SETTINGS_SEGMENT;
    }

    public static String chatTopic(Long groupId) {
        return GROUP_TOPIC_PREFIX + groupId + CHAT_SEGMENT;
    }

    public static String chatDestination(Long groupId) {
        return GROUP_APP_PREFIX + groupId + CHAT_SEGMENT;
    }

    public static String voiceTopic(Long groupId) {
        return GROUP_TOPIC_PREFIX + groupId + VOICE_SEGMENT;
    }

    public static String adminActionsDestination(Long groupId) {
        return GROUP_APP_PREFIX + groupId + ADMIN_ACTIONS_SEGMENT;
    }

    public static String voiceSignalDestination(Long groupId) {
        return GROUP_APP_PREFIX + groupId + VOICE_SIGNAL_SEGMENT;
    }

    // Per-user queue for WebRTC signals; clients subscribe with the "/user" prefix.
    public static String voiceSignalQueue(Long groupId) {
        return VOICE_SIGNAL_QUEUE_PREFIX + groupId + VOICE_SIGNAL_QUEUE_SEGMENT;
    }

    public static Optional<Long> groupIdFromTopic(String destination) {
        return groupIdMatching(GROUP_TOPIC_PATTERN, destination);
    }

    // Matches a group's membership topic so disconnect handling can track session presence.
    public static Optional<Long> groupIdFromMembershipTopic(String destination) {
        return groupIdMatching(MEMBERSHIP_TOPIC_PATTERN, destination);
    }

    private static Optional<Long> groupIdMatching(Pattern pattern, String destination) {
        if (destination == null) {
            return Optional.empty();
        }
        Matcher matcher = pattern.matcher(destination);
        if (!matcher.matches()) {
            return Optional.empty();
        }
        return Optional.of(Long.valueOf(matcher.group("groupId")));
    }
}
