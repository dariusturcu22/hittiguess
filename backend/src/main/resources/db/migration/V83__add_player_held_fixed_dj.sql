ALTER TABLE players ADD COLUMN held_fixed_dj BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE players SET held_fixed_dj = TRUE
WHERE id IN (SELECT fixed_dj_player_id FROM game_sessions WHERE fixed_dj_player_id IS NOT NULL);
