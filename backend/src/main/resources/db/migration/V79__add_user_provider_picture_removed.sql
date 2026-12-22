-- Set by a takedown so that a later Google sign-in does not restore the removed picture.
-- Additive with a default, so the previous release keeps working during a rollout.
ALTER TABLE users
    ADD COLUMN provider_picture_removed BOOLEAN NOT NULL DEFAULT FALSE;
