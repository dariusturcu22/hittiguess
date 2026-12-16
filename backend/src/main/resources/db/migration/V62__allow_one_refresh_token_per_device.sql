-- One refresh token row per device: a user can hold several rows.
-- The old unique constraint on user_id is replaced by a plain lookup index.
-- created_at orders the rows so the oldest goes first when a user passes the cap.
ALTER TABLE refresh_tokens ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();

DO $$
DECLARE
    unique_constraint_name TEXT;
BEGIN
    FOR unique_constraint_name IN
        SELECT constraint_row.conname
        FROM pg_constraint constraint_row
        WHERE constraint_row.conrelid = 'refresh_tokens'::regclass
          AND constraint_row.contype = 'u'
          AND constraint_row.conkey = ARRAY[(
              SELECT attribute_row.attnum
              FROM pg_attribute attribute_row
              WHERE attribute_row.attrelid = 'refresh_tokens'::regclass
                AND attribute_row.attname = 'user_id'
          )]
    LOOP
        EXECUTE format('ALTER TABLE refresh_tokens DROP CONSTRAINT %I', unique_constraint_name);
    END LOOP;
END $$;

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_id ON refresh_tokens (user_id);
