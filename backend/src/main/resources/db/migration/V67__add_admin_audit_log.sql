-- Records one row per admin write action: who did it, what action, which target, and when.
-- Append-only from the application; no update or delete path exists. Additive, so the previous
-- release keeps working during a rollout.
CREATE TABLE admin_audit_log (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    actor_username VARCHAR(255) NOT NULL,
    action VARCHAR(64) NOT NULL,
    target_type VARCHAR(64),
    target_id VARCHAR(255),
    detail VARCHAR(512),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- The admin view reads newest first.
CREATE INDEX idx_admin_audit_log_created_at ON admin_audit_log (created_at DESC);
