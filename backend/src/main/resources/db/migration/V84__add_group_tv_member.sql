-- The member whose screen shows a room game and does not play. Null means TV mode is off.
ALTER TABLE groups ADD COLUMN tv_member_id BIGINT;
