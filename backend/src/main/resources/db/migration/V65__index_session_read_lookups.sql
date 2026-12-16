CREATE INDEX IF NOT EXISTS player_cards_player_id_idx ON player_cards (player_id);
CREATE INDEX IF NOT EXISTS rounds_session_id_idx ON rounds (session_id);
CREATE INDEX IF NOT EXISTS players_session_id_idx ON players (session_id);
