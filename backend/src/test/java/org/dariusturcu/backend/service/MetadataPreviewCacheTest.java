package org.dariusturcu.backend.service;

import org.dariusturcu.backend.model.ai.AiResponse;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class MetadataPreviewCacheTest {

    private static final Instant START = Instant.parse("2026-01-01T00:00:00Z");
    private static final Long USER_ID = 7L;
    private static final Long OTHER_USER_ID = 8L;

    private final Clock clock = mock(Clock.class);
    private final MetadataPreviewCache cache = new MetadataPreviewCache(clock);
    private final AiResponse response = new AiResponse(null, null, 0, null, "SUCCESS", null, null);

    @Test
    void aPreviewBelongsToOneUserAndExpires() {
        when(clock.instant()).thenReturn(START);
        cache.put(USER_ID, "video", response);

        assertThat(cache.find(USER_ID, "video")).containsSame(response);
        assertThat(cache.find(OTHER_USER_ID, "video")).isEmpty();

        when(clock.instant()).thenReturn(START.plus(MetadataPreviewCache.TIME_TO_LIVE));
        assertThat(cache.find(USER_ID, "video")).isEmpty();
    }

    @Test
    void aNewPreviewDropsTheAbandonedOnes() {
        when(clock.instant()).thenReturn(START);
        cache.put(USER_ID, "abandoned", response);
        when(clock.instant()).thenReturn(START.plus(MetadataPreviewCache.TIME_TO_LIVE));

        cache.put(USER_ID, "new", response);

        assertThat(cache.size()).isEqualTo(1);
    }
}
