ALTER TABLE guests DROP CONSTRAINT guests_group_id_fkey;
ALTER TABLE guests ADD CONSTRAINT guests_group_id_fkey
    FOREIGN KEY (group_id) REFERENCES groups (id) ON DELETE CASCADE;
