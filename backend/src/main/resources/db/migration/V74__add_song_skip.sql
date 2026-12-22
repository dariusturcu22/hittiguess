ALTER TABLE game_sessions
    ADD COLUMN skips_used INTEGER NOT NULL DEFAULT 0;

ALTER TABLE song_reports
    ADD COLUMN reason VARCHAR(32);

-- A skip report carries a reason. The one-report-per-user rule applies to reports without one.
ALTER TABLE song_reports
    DROP CONSTRAINT IF EXISTS uq_song_report_reporter_song;

CREATE UNIQUE INDEX uq_song_report_reporter_song
    ON song_reports (reporter_id, song_id)
    WHERE reason IS NULL;
