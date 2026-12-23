-- Additive nullable columns so the previous release keeps running during rollout.
ALTER TABLE users
    ADD COLUMN accepted_terms_version VARCHAR(32),
    ADD COLUMN accepted_terms_at TIMESTAMPTZ;
