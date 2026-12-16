-- Access tokens carry this number. Raising it ends every access token of the account.
ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0;
