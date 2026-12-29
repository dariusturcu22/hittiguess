-- The defaults cover accounts that an older server version creates during a deploy.
ALTER TABLE users ADD COLUMN ready_made_picture VARCHAR(32) NOT NULL DEFAULT 'fox';
ALTER TABLE users ADD COLUMN picture_source VARCHAR(16) NOT NULL DEFAULT 'READY_MADE';

-- An existing account keeps the picture it shows and also gets a ready-made one to return to.
UPDATE users SET
    ready_made_picture = (ARRAY[
        'fox', 'frog', 'panda', 'owl', 'cat', 'dog', 'koala', 'rabbit', 'tiger', 'monkey',
        'pig', 'lion', 'penguin', 'duck', 'bear', 'sloth', 'raccoon', 'unicorn', 'hedgehog', 'shark'
    ])[1 + id % 20],
    picture_source = CASE
        WHEN avatar_image IS NOT NULL THEN 'UPLOADED'
        WHEN image_url IS NOT NULL THEN 'PROVIDER'
        ELSE 'READY_MADE'
    END;

UPDATE users SET ready_made_picture = guests.picture_id FROM guests WHERE guests.user_id = users.id;

-- Places that showed only a letter show the ready-made picture.
UPDATE members SET avatar_url = 'guest-picture:' || users.ready_made_picture
    FROM users WHERE users.id = members.user_id AND members.avatar_url IS NULL;
UPDATE playlist_memberships SET avatar_url = 'guest-picture:' || users.ready_made_picture
    FROM users WHERE users.id = playlist_memberships.user_id AND playlist_memberships.avatar_url IS NULL;
UPDATE players SET avatar_url = 'guest-picture:' || users.ready_made_picture
    FROM users WHERE users.id = players.user_id AND players.avatar_url IS NULL;
