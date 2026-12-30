package org.dariusturcu.backend.analytics;

import java.util.Map;

/** Something that people did, counted without saying who did it. */
public record UsageEvent(AnalyticsEventType type, Map<String, Object> details) {

    public static UsageEvent of(AnalyticsEventType type) {
        return new UsageEvent(type, Map.of());
    }
}
