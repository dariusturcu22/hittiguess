-- Index of the next unplayed row in game_session_song_queue. The column stays null for sessions
-- that already exist, whose queue holds only unplayed songs and is consumed from the front.
ALTER TABLE game_sessions ADD COLUMN next_queue_position INTEGER;
