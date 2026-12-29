-- Every renewal of one login shares a device_id, so an older token ends only after a newer one is used.
-- The default covers rows that a release without this column inserts during a deploy.
ALTER TABLE refresh_tokens ADD COLUMN device_id UUID NOT NULL DEFAULT gen_random_uuid();

CREATE INDEX idx_refresh_tokens_device_id ON refresh_tokens (device_id);
