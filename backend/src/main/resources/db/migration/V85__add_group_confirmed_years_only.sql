-- True when a playlist game leaves out songs whose year nobody confirmed.
ALTER TABLE groups ADD COLUMN confirmed_years_only BOOLEAN NOT NULL DEFAULT FALSE;
