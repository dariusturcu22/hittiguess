-- Who put the song into this playlist. songs.added_by names who first brought it into the catalog,
-- which is empty for a seeded song.
ALTER TABLE song_playlists ADD COLUMN added_by BIGINT REFERENCES users (id) ON DELETE SET NULL;
CREATE INDEX song_playlists_added_by_idx ON song_playlists (added_by);

-- An import job names the account that ran it. The first import of a song into the playlist added it.
UPDATE song_playlists link SET added_by = importer.user_id
FROM (
    SELECT DISTINCT ON (job.playlist_id, item.song_id) job.playlist_id, item.song_id, users.id AS user_id
    FROM playlist_import_job_items item
    JOIN playlist_import_jobs job ON job.id = item.job_id
    JOIN users ON users.username = job.submitted_by_username
    WHERE item.song_id IS NOT NULL
    ORDER BY job.playlist_id, item.song_id, job.created_at
) importer
WHERE importer.playlist_id = link.playlist_id AND importer.song_id = link.song_id;

-- The account that brought the song into the catalog did so through a playlist that it belongs to.
UPDATE song_playlists link SET added_by = songs.added_by
FROM songs, playlist_memberships membership
WHERE link.added_by IS NULL
  AND songs.id = link.song_id
  AND membership.playlist_id = link.playlist_id
  AND membership.user_id = songs.added_by;

-- Only the owner can have added a song when no other member may add songs.
UPDATE song_playlists link SET added_by = playlists.owner_id
FROM playlists
WHERE link.added_by IS NULL
  AND playlists.id = link.playlist_id
  AND NOT EXISTS (
      SELECT 1 FROM playlist_memberships membership
      WHERE membership.playlist_id = playlists.id
        AND membership.user_id <> playlists.owner_id
        AND membership.can_write
  );
