#!/usr/bin/env python3
"""Idempotent local database seeder for hittiguess load testing.

Seeds verified loadtest user accounts, synthetic songs with artists, and a public
playlist inside the local Postgres container without touching production data.
"""

import argparse
import os
import subprocess
import sys
from typing import List, Optional

DEFAULT_POSTGRES_CONTAINER = "hittiguess-postgres"
DEFAULT_POSTGRES_USER = "hittiguess"
DEFAULT_POSTGRES_DB = "hittiguess"
DEFAULT_ACCOUNT_COUNT = 240
DEFAULT_SONG_COUNT = 100
DEFAULT_PLAYLIST_NAME = "Loadtest Catalog"
DEFAULT_PLAYLIST_INVITE_CODE = "loadtest-catalog-invite"
DEFAULT_PLAYLIST_COLOR = "#4F46E5"
DEFAULT_PLAYLIST_DESCRIPTION = "Synthetic catalog seeded for local load testing."
DEFAULT_SONG_COLOR = "#4F46E5"
DEFAULT_SONG_DURATION_SECONDS = 200
DEFAULT_SONG_RELEASE_YEAR_BASE = 1950
DEFAULT_SONG_RELEASE_YEAR_SPAN = 75
DEFAULT_USER_PREFIX = "loadtest_player_"
DEFAULT_USER_EMAIL_DOMAIN = "hittiguess.local"
DEFAULT_BCRYPT_COST = 12
DEFAULT_PASSWORD = "LoadtestPassword123!"
# BCrypt cost-12 hash of DEFAULT_PASSWORD so seeding works without third-party packages.
DEFAULT_PASSWORD_HASH = "$2a$12$19C3GN.R9unoGJeDPzkNy.xDyuECNHxoZJ8AJfHu7O923r2JXthni"
YOUTUBE_ID_PREFIX = "LDTST"
DEFAULT_ROLE = "USER"
DEFAULT_AUTH_PROVIDER = "LOCAL"
DEFAULT_VERIFICATION_STATUS = "UNVERIFIED"
DEFAULT_ARTIST_ROLE = "MAIN"
DEFAULT_ARTIST_DISPLAY_ORDER = 0
OWNER_ACCOUNT_INDEX = 1
MIN_ACCOUNT_COUNT = 1
MIN_SONG_COUNT = 1
POSTGRES_TIMEOUT_SECONDS = 60


def escape_sql_literal(value: str) -> str:
    """Escapes single quotes for safe SQL string literals."""
    return value.replace("'", "''")


def compute_bcrypt_hash(password: str) -> str:
    """Computes a BCrypt cost-12 hash using htpasswd when a custom password is given."""
    if password == DEFAULT_PASSWORD:
        return DEFAULT_PASSWORD_HASH
    result = subprocess.run(
        ["htpasswd", "-bnBC", str(DEFAULT_BCRYPT_COST), "", password],
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode != 0:
        raise RuntimeError(
            "Custom --password requires htpasswd to generate a BCrypt hash, or use the default password."
        )
    unused_user_prefix, raw_hash = result.stdout.strip().split(":", 1)
    if raw_hash.startswith("$2y$"):
        return "$2a$" + raw_hash.removeprefix("$2y$")
    return raw_hash


def format_username(account_index: int) -> str:
    """Returns the deterministic username for a seeded loadtest account."""
    return f"{DEFAULT_USER_PREFIX}{account_index:03d}"


def format_email(account_index: int) -> str:
    """Returns the deterministic email address for a seeded loadtest account."""
    return f"{format_username(account_index)}@{DEFAULT_USER_EMAIL_DOMAIN}"


def build_cleanup_sql() -> str:
    """Builds SQL that removes active memberships, groups, and sessions of loadtest users."""
    user_pattern = escape_sql_literal(f"{DEFAULT_USER_PREFIX}%")
    return f"""
BEGIN;
CREATE TEMP TABLE _loadtest_groups ON COMMIT DROP AS
SELECT DISTINCT members.group_id AS id
FROM members
JOIN users ON users.id = members.user_id
WHERE users.username LIKE '{user_pattern}';

CREATE TEMP TABLE _loadtest_sessions ON COMMIT DROP AS
SELECT DISTINCT players.session_id AS id
FROM players
JOIN users ON users.id = players.user_id
WHERE users.username LIKE '{user_pattern}'
UNION
SELECT game_sessions.id
FROM game_sessions
WHERE game_sessions.group_id IN (SELECT id FROM _loadtest_groups);

DELETE FROM bets
WHERE round_id IN (SELECT id FROM rounds WHERE session_id IN (SELECT id FROM _loadtest_sessions));
DELETE FROM guesses
WHERE round_id IN (SELECT id FROM rounds WHERE session_id IN (SELECT id FROM _loadtest_sessions));
DELETE FROM round_betting_skips
WHERE round_id IN (SELECT id FROM rounds WHERE session_id IN (SELECT id FROM _loadtest_sessions));
DELETE FROM rounds WHERE session_id IN (SELECT id FROM _loadtest_sessions);
DELETE FROM player_cards
WHERE player_id IN (SELECT id FROM players WHERE session_id IN (SELECT id FROM _loadtest_sessions));
DELETE FROM players WHERE session_id IN (SELECT id FROM _loadtest_sessions);
DELETE FROM game_session_song_queue WHERE session_id IN (SELECT id FROM _loadtest_sessions);
DELETE FROM game_sessions WHERE id IN (SELECT id FROM _loadtest_sessions);
DELETE FROM group_playlists WHERE group_id IN (SELECT id FROM _loadtest_groups);
DELETE FROM members
WHERE group_id IN (SELECT id FROM _loadtest_groups)
   OR user_id IN (SELECT id FROM users WHERE username LIKE '{user_pattern}');
DELETE FROM groups WHERE id IN (SELECT id FROM _loadtest_groups);
COMMIT;
""".strip()


def build_seed_sql(account_count: int, song_count: int, password_hash: str) -> str:
    """Builds idempotent SQL to seed verified loadtest users, songs, artists, and playlist."""
    escaped_hash = escape_sql_literal(password_hash)
    escaped_playlist_name = escape_sql_literal(DEFAULT_PLAYLIST_NAME)
    escaped_invite_code = escape_sql_literal(DEFAULT_PLAYLIST_INVITE_CODE)
    escaped_playlist_color = escape_sql_literal(DEFAULT_PLAYLIST_COLOR)
    escaped_playlist_description = escape_sql_literal(DEFAULT_PLAYLIST_DESCRIPTION)
    escaped_song_color = escape_sql_literal(DEFAULT_SONG_COLOR)
    owner_username = escape_sql_literal(format_username(OWNER_ACCOUNT_INDEX))

    user_values: List[str] = []
    for account_index in range(1, account_count + 1):
        username = escape_sql_literal(format_username(account_index))
        email = escape_sql_literal(format_email(account_index))
        user_values.append(
            f"('{username}', '{email}', '{escaped_hash}', '{DEFAULT_AUTH_PROVIDER}', "
            f"'{DEFAULT_ROLE}', TRUE, FALSE, 0)"
        )

    song_values: List[str] = []
    for song_index in range(1, song_count + 1):
        title = escape_sql_literal(f"Loadtest Song {song_index:03d}")
        release_year = DEFAULT_SONG_RELEASE_YEAR_BASE + (song_index % DEFAULT_SONG_RELEASE_YEAR_SPAN)
        youtube_id = escape_sql_literal(f"{YOUTUBE_ID_PREFIX}{song_index:06d}")
        normalized_key = escape_sql_literal(f"loadtest artist {song_index:03d}\x01loadtest song {song_index:03d}")
        song_values.append(
            f"('{title}', {release_year}, '{youtube_id}', '{escaped_song_color}', "
            f"'{DEFAULT_VERIFICATION_STATUS}', {DEFAULT_SONG_DURATION_SECONDS}, NOW(), '{normalized_key}')"
        )

    artist_values: List[str] = []
    for song_index in range(1, song_count + 1):
        youtube_id = escape_sql_literal(f"{YOUTUBE_ID_PREFIX}{song_index:06d}")
        artist_name = escape_sql_literal(f"Loadtest Artist {song_index:03d}")
        artist_values.append(
            f"songs.id, '{artist_name}', '{DEFAULT_ARTIST_ROLE}', {DEFAULT_ARTIST_DISPLAY_ORDER} "
            f"FROM songs WHERE songs.youtube_id = '{youtube_id}' "
            f"AND NOT EXISTS (SELECT 1 FROM song_artists WHERE song_artists.song_id = songs.id)"
        )

    artist_inserts = "\n".join(
        f"INSERT INTO song_artists (song_id, name, role, display_order) SELECT {clause};"
        for clause in artist_values
    )

    youtube_ids_list = ", ".join(
        f"'{escape_sql_literal(f'{YOUTUBE_ID_PREFIX}{song_index:06d}')}'"
        for song_index in range(1, song_count + 1)
    )

    user_insert_values = ",\n    ".join(user_values)
    song_insert_values = ",\n    ".join(song_values)

    return f"""
BEGIN;
INSERT INTO users (username, email, password, auth_provider, role, email_verified, two_factor_enabled, failed_login_attempts)
VALUES
    {user_insert_values}
ON CONFLICT (email) DO UPDATE
SET password = EXCLUDED.password,
    email_verified = TRUE,
    two_factor_enabled = FALSE,
    failed_login_attempts = 0,
    login_locked_until = NULL;

INSERT INTO songs (title, release_year, youtube_id, color, verification_status, duration_seconds, duration_fetched_at, normalized_key)
SELECT seed_row.title, seed_row.release_year, seed_row.youtube_id, seed_row.color,
       seed_row.verification_status, seed_row.duration_seconds, seed_row.duration_fetched_at, seed_row.normalized_key
FROM (VALUES
    {song_insert_values}
) AS seed_row(title, release_year, youtube_id, color, verification_status, duration_seconds, duration_fetched_at, normalized_key)
WHERE NOT EXISTS (
    SELECT 1 FROM songs existing_song WHERE existing_song.youtube_id = seed_row.youtube_id
);

{artist_inserts}

UPDATE song_artists
SET role = '{DEFAULT_ARTIST_ROLE}'
FROM songs
WHERE song_artists.song_id = songs.id
  AND songs.youtube_id IN ({youtube_ids_list})
  AND song_artists.role <> '{DEFAULT_ARTIST_ROLE}';

INSERT INTO playlists (name, color, invite_code, owner_id, is_public, description, created_at)
SELECT '{escaped_playlist_name}', '{escaped_playlist_color}', '{escaped_invite_code}',
       owner_user.id, TRUE, '{escaped_playlist_description}', NOW()
FROM users owner_user
WHERE owner_user.username = '{owner_username}'
ON CONFLICT (invite_code) DO UPDATE
SET name = EXCLUDED.name,
    is_public = TRUE;

INSERT INTO song_playlists (song_id, playlist_id)
SELECT seed_songs.id, target_playlist.id
FROM songs seed_songs
CROSS JOIN playlists target_playlist
WHERE target_playlist.invite_code = '{escaped_invite_code}'
  AND seed_songs.youtube_id IN ({youtube_ids_list})
ON CONFLICT (song_id, playlist_id) DO NOTHING;

SELECT target_playlist.id AS loadtest_playlist_id
FROM playlists target_playlist
WHERE target_playlist.invite_code = '{escaped_invite_code}';
COMMIT;
""".strip()


def run_psql(container_name: str, database_user: Optional[str], database_name: Optional[str], sql_text: str) -> str:
    """Executes SQL inside the Postgres Docker container using container env defaults when omitted."""
    resolved_user = database_user or os.environ.get("DB_USERNAME", DEFAULT_POSTGRES_USER)
    resolved_db = database_name or os.environ.get("DB_NAME", DEFAULT_POSTGRES_DB)
    command = [
        "docker",
        "exec",
        "-i",
        container_name,
        "psql",
        "-v",
        "ON_ERROR_STOP=1",
        "-t",
        "-A",
        "-U",
        resolved_user,
        "-d",
        resolved_db,
    ]
    result = subprocess.run(
        command,
        input=sql_text,
        capture_output=True,
        text=True,
        timeout=POSTGRES_TIMEOUT_SECONDS,
        check=False,
    )
    if result.returncode != 0:
        raise RuntimeError(f"psql failed ({result.returncode}): {result.stderr.strip()}")
    return result.stdout.strip()


def parse_playlist_id(psql_output: str) -> int:
    """Extracts the seeded playlist id from psql unaligned output."""
    non_empty_lines = [line.strip() for line in psql_output.splitlines() if line.strip().isdigit()]
    if not non_empty_lines:
        raise RuntimeError(f"Could not find loadtest_playlist_id in psql output: {psql_output}")
    *unused_leading_lines, last_numeric_line = non_empty_lines
    return int(last_numeric_line)


def main() -> int:
    parser = argparse.ArgumentParser(description="Seed local Postgres data for hittiguess load testing")
    parser.add_argument("--accounts", type=int, default=DEFAULT_ACCOUNT_COUNT, help="Number of verified accounts to seed")
    parser.add_argument("--songs", type=int, default=DEFAULT_SONG_COUNT, help="Number of catalog songs to seed")
    parser.add_argument("--password", type=str, default=DEFAULT_PASSWORD, help="Password for seeded loadtest accounts")
    parser.add_argument("--postgres-container", type=str, default=DEFAULT_POSTGRES_CONTAINER, help="Postgres container name")
    parser.add_argument("--db-user", type=str, default=None, help="Postgres username override")
    parser.add_argument("--db-name", type=str, default=None, help="Postgres database name override")
    parser.add_argument("--cleanup-active", action="store_true", help="Remove active groups/sessions owned by loadtest users")
    parser.add_argument("--print-sql-only", action="store_true", help="Print SQL instead of running docker exec")
    arguments = parser.parse_args()

    if arguments.accounts < MIN_ACCOUNT_COUNT:
        print(f"Error: --accounts must be at least {MIN_ACCOUNT_COUNT}", file=sys.stderr)
        return 1
    if arguments.songs < MIN_SONG_COUNT:
        print(f"Error: --songs must be at least {MIN_SONG_COUNT}", file=sys.stderr)
        return 1

    if arguments.cleanup_active:
        cleanup_sql = build_cleanup_sql()
        if arguments.print_sql_only:
            print(cleanup_sql)
            return 0
        run_psql(arguments.postgres_container, arguments.db_user, arguments.db_name, cleanup_sql)
        print("Cleaned up active loadtest groups and sessions.")
        return 0

    password_hash = compute_bcrypt_hash(arguments.password)
    seed_sql = build_seed_sql(arguments.accounts, arguments.songs, password_hash)
    if arguments.print_sql_only:
        print(seed_sql)
        return 0

    output = run_psql(arguments.postgres_container, arguments.db_user, arguments.db_name, seed_sql)
    playlist_id = parse_playlist_id(output)
    print(f"Seeded {arguments.accounts} verified accounts and {arguments.songs} songs.")
    print(f"PLAYLIST_ID={playlist_id}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
