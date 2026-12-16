-- The year the patient pipeline saved for a recheck run. Backfilled from the history row written
-- while the run was open. Additive, so the previous release keeps working during a rollout.
ALTER TABLE pipeline_runs ADD COLUMN patient_year INT;

UPDATE pipeline_runs run SET patient_year = (
    SELECT history.patient_year FROM pending_imports history
    WHERE history.youtube_id = run.youtube_id AND history.origin = run.origin
        AND history.enqueued_at >= run.created_at AT TIME ZONE 'UTC'
        AND history.enqueued_at <= COALESCE(run.finished_at, now()) AT TIME ZONE 'UTC'
    ORDER BY history.id DESC LIMIT 1
)
WHERE run.origin IN ('FAST_TIER_RECHECK', 'USER_ADD_RECHECK');
