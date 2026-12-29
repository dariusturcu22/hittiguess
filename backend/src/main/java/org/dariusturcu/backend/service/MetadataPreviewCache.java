package org.dariusturcu.backend.service;

import org.dariusturcu.backend.model.ai.AiResponse;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

// Keeps each user's looked-up songs until they are saved or expire. Every write drops the expired ones.
class MetadataPreviewCache {

    static final Duration TIME_TO_LIVE = Duration.ofMinutes(10);

    private record Key(Long userId, String youtubeId) {
    }

    private record Preview(AiResponse response, Instant expiresAt) {
    }

    private final Clock clock;
    private final Map<Key, Preview> previewByKey = new ConcurrentHashMap<>();

    MetadataPreviewCache(Clock clock) {
        this.clock = clock;
    }

    void put(Long userId, String youtubeId, AiResponse response) {
        Instant now = clock.instant();
        previewByKey.values().removeIf(preview -> !preview.expiresAt().isAfter(now));
        previewByKey.put(new Key(userId, youtubeId), new Preview(response, now.plus(TIME_TO_LIVE)));
    }

    Optional<AiResponse> find(Long userId, String youtubeId) {
        return Optional.ofNullable(previewByKey.get(new Key(userId, youtubeId)))
                .filter(preview -> preview.expiresAt().isAfter(clock.instant()))
                .map(Preview::response);
    }

    int size() {
        return previewByKey.size();
    }
}
