-- The first-run How to play prompt. Accounts that exist already are marked as seen; new rows start unseen.
ALTER TABLE users
    ADD COLUMN how_to_play_seen BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE users
    ALTER COLUMN how_to_play_seen SET DEFAULT FALSE;
