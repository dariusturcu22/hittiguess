CREATE TABLE blocked_videos (
    youtube_id VARCHAR(255) PRIMARY KEY,
    blocked_at TIMESTAMPTZ  NOT NULL
);
