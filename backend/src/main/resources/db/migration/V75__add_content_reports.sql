CREATE TABLE content_reports (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    reporter_id BIGINT REFERENCES users (id) ON DELETE SET NULL,
    target_type VARCHAR(32) NOT NULL,
    target_id BIGINT NOT NULL,
    -- Set when the reported content belongs to one account, so it goes when the account goes.
    target_user_id BIGINT REFERENCES users (id) ON DELETE CASCADE,
    target_label TEXT NOT NULL,
    target_detail TEXT,
    message TEXT NOT NULL,
    status VARCHAR(16) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL
);

CREATE UNIQUE INDEX uq_content_report_open_reporter_target
    ON content_reports (reporter_id, target_type, target_id)
    WHERE status = 'OPEN';

CREATE INDEX idx_content_reports_status_target
    ON content_reports (status, target_type, target_id);

CREATE INDEX idx_content_reports_reporter ON content_reports (reporter_id);

ALTER TABLE playlists
    ADD COLUMN hidden_from_explore BOOLEAN NOT NULL DEFAULT FALSE;
