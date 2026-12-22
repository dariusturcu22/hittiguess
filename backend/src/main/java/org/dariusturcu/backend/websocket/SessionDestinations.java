package org.dariusturcu.backend.websocket;

import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

// Per-session STOMP destinations; subscribing to the round topic registers presence in PresenceRegistry.
public final class SessionDestinations {

    private static final String SESSION_TOPIC_PREFIX = "/topic/sessions/";
    private static final String SESSION_APP_PREFIX = "/app/sessions/";

    private static final String ROUND_SEGMENT = "/round";
    private static final String ENDED_SEGMENT = "/ended";
    private static final String PREVIEW_SEGMENT = "/preview";
    private static final String PLACE_SEGMENT = "/place";
    private static final String GUESS_SEGMENT = "/guess";
    private static final String BET_SEGMENT = "/bet";
    private static final String SKIP_BETTING_SEGMENT = "/skip-betting";
    private static final String SKIP_SONG_SEGMENT = "/skip-song";
    private static final String SONG_SIGNAL_SEGMENT = "/song/signal";
    private static final String SESSION_QUEUE_PREFIX = "/queue/sessions/";
    private static final String GUESS_RESULT_SEGMENT = "/guess-result";
    private static final String ACTION_ERROR_SEGMENT = "/action-error";
    private static final String SONG_SIGNAL_QUEUE_SEGMENT = "/song-signal";

    private static final Pattern SESSION_TOPIC_PATTERN = Pattern.compile(
            "^" + Pattern.quote(SESSION_TOPIC_PREFIX) + "(?<sessionId>\\d+)/[^/]+$");
    private static final Pattern ROUND_TOPIC_PATTERN = Pattern.compile(
            "^" + Pattern.quote(SESSION_TOPIC_PREFIX) + "(?<sessionId>\\d+)" + Pattern.quote(ROUND_SEGMENT) + "$");

    private SessionDestinations() {
    }

    public static String roundTopic(Long sessionId) {
        return SESSION_TOPIC_PREFIX + sessionId + ROUND_SEGMENT;
    }

    // Separate from roundTopic so clients only needing final results can subscribe independently.
    public static String endedTopic(Long sessionId) {
        return SESSION_TOPIC_PREFIX + sessionId + ENDED_SEGMENT;
    }

    // Per-user queue for guess results; clients subscribe with the "/user" prefix.
    public static String guessResultQueue(Long sessionId) {
        return SESSION_QUEUE_PREFIX + sessionId + GUESS_RESULT_SEGMENT;
    }

    // Per-user queue for rejected game actions; clients subscribe with the "/user" prefix.
    public static String actionErrorQueue(Long sessionId) {
        return SESSION_QUEUE_PREFIX + sessionId + ACTION_ERROR_SEGMENT;
    }

    public static String previewDestination(Long sessionId) {
        return SESSION_APP_PREFIX + sessionId + PREVIEW_SEGMENT;
    }

    public static String placeDestination(Long sessionId) {
        return SESSION_APP_PREFIX + sessionId + PLACE_SEGMENT;
    }

    public static String guessDestination(Long sessionId) {
        return SESSION_APP_PREFIX + sessionId + GUESS_SEGMENT;
    }

    public static String betDestination(Long sessionId) {
        return SESSION_APP_PREFIX + sessionId + BET_SEGMENT;
    }

    public static String skipBettingDestination(Long sessionId) {
        return SESSION_APP_PREFIX + sessionId + SKIP_BETTING_SEGMENT;
    }

    public static String skipSongDestination(Long sessionId) {
        return SESSION_APP_PREFIX + sessionId + SKIP_SONG_SEGMENT;
    }

    public static String songSignalDestination(Long sessionId) {
        return SESSION_APP_PREFIX + sessionId + SONG_SIGNAL_SEGMENT;
    }

    // Per-user queue for song WebRTC signals; clients subscribe with the "/user" prefix.
    public static String songSignalQueue(Long sessionId) {
        return SESSION_QUEUE_PREFIX + sessionId + SONG_SIGNAL_QUEUE_SEGMENT;
    }

    public static Optional<Long> sessionIdFromTopic(String destination) {
        return sessionIdMatching(SESSION_TOPIC_PATTERN, destination);
    }

    public static Optional<Long> sessionIdFromRoundTopic(String destination) {
        return sessionIdMatching(ROUND_TOPIC_PATTERN, destination);
    }

    private static Optional<Long> sessionIdMatching(Pattern pattern, String destination) {
        if (destination == null) {
            return Optional.empty();
        }
        Matcher matcher = pattern.matcher(destination);
        if (!matcher.matches()) {
            return Optional.empty();
        }
        return Optional.of(Long.valueOf(matcher.group("sessionId")));
    }
}
