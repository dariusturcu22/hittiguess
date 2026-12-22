-- A report outlives the account it names, so deleting an account does not clear it from the review queue.
ALTER TABLE content_reports
    DROP CONSTRAINT content_reports_target_user_id_fkey,
    ADD CONSTRAINT content_reports_target_user_id_fkey
        FOREIGN KEY (target_user_id) REFERENCES users (id) ON DELETE SET NULL;

-- Null while a report is open. Additive, so the previous release keeps working during a rollout.
ALTER TABLE content_reports
    ADD COLUMN resolved_at TIMESTAMPTZ;

UPDATE content_reports SET resolved_at = created_at WHERE status <> 'OPEN';
