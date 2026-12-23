-- An admin mute of chat. Additive with a default, so the previous release keeps working during a rollout.
ALTER TABLE users
    ADD COLUMN chat_muted BOOLEAN NOT NULL DEFAULT FALSE;
