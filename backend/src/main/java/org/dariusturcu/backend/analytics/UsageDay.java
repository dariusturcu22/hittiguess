package org.dariusturcu.backend.analytics;

import java.time.LocalDate;

public record UsageDay(LocalDate date, long gamesStarted, long gamesFinished, long signIns, long failedSignIns,
        long playlistsCreated) {

    static UsageDay empty(LocalDate date) {
        return new UsageDay(date, 0, 0, 0, 0, 0);
    }
}
