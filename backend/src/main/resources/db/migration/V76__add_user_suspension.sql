-- Null for an account in good standing. Additive, so the previous release keeps working during a rollout.
ALTER TABLE users
    ADD COLUMN suspended_at TIMESTAMPTZ;
