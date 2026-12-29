-- The random ID of a player's browser, as a hash, for as long as the game runs.
CREATE TABLE game_player_devices (
    session_id BIGINT NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_hash VARCHAR(64) NOT NULL,
    PRIMARY KEY (session_id, user_id)
);

-- Only a finished game keeps the hash.
ALTER TABLE game_participant_summaries ADD COLUMN device_hash VARCHAR(64);
CREATE INDEX game_participant_device ON game_participant_summaries(device_hash) WHERE device_hash IS NOT NULL;

ALTER TABLE users ADD COLUMN test_account BOOLEAN NOT NULL DEFAULT FALSE;
