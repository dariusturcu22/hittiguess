package org.dariusturcu.backend.analytics;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/** Counts usage events for each day of the reader's time zone. A day without events is part of the answer. */
@Service
public class UsageStatisticsService {

    static final int DAY_COUNT = 30;

    // An interrupted game ended, but nobody finished it.
    private static final String COUNT_BY_DAY_SQL = """
            SELECT (occurred_at AT TIME ZONE ?)::date AS day,
                count(*) FILTER (WHERE event_type = 'GAME_SESSION_STARTED') AS games_started,
                count(*) FILTER (WHERE event_type = 'GAME_SESSION_ENDED'
                    AND payload ->> 'interrupted' IS DISTINCT FROM 'true') AS games_finished,
                count(*) FILTER (WHERE event_type = 'LOGIN') AS sign_ins,
                count(*) FILTER (WHERE event_type = 'FAILED_LOGIN_ATTEMPT') AS failed_sign_ins,
                count(*) FILTER (WHERE event_type = 'PLAYLIST_CREATED') AS playlists_created
            FROM analytics_events WHERE occurred_at >= ? GROUP BY day
            """;

    private final JdbcTemplate analyticsJdbcTemplate;
    private final Clock clock;

    @Autowired
    public UsageStatisticsService(@Qualifier("analyticsJdbcTemplate") JdbcTemplate analyticsJdbcTemplate) {
        this(analyticsJdbcTemplate, Clock.systemUTC());
    }

    UsageStatisticsService(JdbcTemplate analyticsJdbcTemplate, Clock clock) {
        this.analyticsJdbcTemplate = analyticsJdbcTemplate;
        this.clock = clock;
    }

    public List<UsageDay> recentDays(ZoneId zone) {
        LocalDate today = LocalDate.now(clock.withZone(zone));
        LocalDate firstDay = today.minusDays(DAY_COUNT - 1L);
        Map<LocalDate, UsageDay> countedDays = analyticsJdbcTemplate.query(COUNT_BY_DAY_SQL, (row, rowNumber) -> new UsageDay(
                        row.getObject("day", LocalDate.class), row.getLong("games_started"), row.getLong("games_finished"),
                        row.getLong("sign_ins"), row.getLong("failed_sign_ins"), row.getLong("playlists_created")),
                        zone.getId(), Timestamp.from(firstDay.atStartOfDay(zone).toInstant()))
                .stream().collect(Collectors.toMap(UsageDay::date, Function.identity()));
        return firstDay.datesUntil(today.plusDays(1))
                .map(date -> countedDays.getOrDefault(date, UsageDay.empty(date))).toList();
    }
}
