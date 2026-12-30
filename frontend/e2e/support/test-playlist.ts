import { expect, test, type Page } from "@playwright/test";

import { sendUntilAccepted } from "./real-accounts";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";
const PLAYLISTS_API_PATH = "/api/users/me/playlists";
const SONG_COLOR = "89b4fa";
const SONG_RELEASE_YEAR = 1990;
const SONG_NUMBER_WIDTH = 2;
// Song creation allows ten requests a minute for each user.
const NEW_SONG_MILLISECONDS = 7_000;
// The server asks for this many times the cards on full timelines, because wrong guesses use up songs too.
const SONG_COUNT_HEADROOM = 3;

export interface TestPlaylistSeed {
  name: string;
  /** Nine characters, so that the two digits of the song number complete a video ID. */
  videoIdPrefix: string;
  firstSongNumber: number;
  songCount: number;
}

type HeadersReader = (page: Page) => Promise<Record<string, string>>;

export function songCountToStart(playerCount: number, winConditionCardCount: number): number {
  return playerCount * winConditionCardCount * SONG_COUNT_HEADROOM;
}

/**
 * Finds or fills a playlist by name. It stays in the local database, so only the first run waits for the
 * song limit. Every song has the same year, so each placement is right and a game always reaches a winner.
 */
export async function ensureTestPlaylist(page: Page, readHeaders: HeadersReader, seed: TestPlaylistSeed): Promise<number> {
  const listResponse = await page.request.get(`${API_BASE_URL}${PLAYLISTS_API_PATH}`);
  expect(listResponse.ok(), await listResponse.text()).toBeTruthy();
  const playlists = await listResponse.json() as { id: number; name: string; songCount: number }[];
  const existing = playlists.find((playlist) => playlist.name === seed.name && playlist.songCount >= seed.songCount);
  if (existing) return existing.id;

  test.setTimeout(test.info().timeout + seed.songCount * NEW_SONG_MILLISECONDS);
  const playlistResponse = await sendUntilAccepted(page, async () => page.request.post(`${API_BASE_URL}${PLAYLISTS_API_PATH}`, { headers: await readHeaders(page) }));
  expect(playlistResponse.ok(), await playlistResponse.text()).toBeTruthy();
  const playlist = await playlistResponse.json() as { id: number };
  for (let songIndex = 0; songIndex < seed.songCount; songIndex++) {
    const songNumber = String(seed.firstSongNumber + songIndex).padStart(SONG_NUMBER_WIDTH, "0");
    const songResponse = await sendUntilAccepted(page, async () => page.request.post(`${API_BASE_URL}/api/playlists/${playlist.id}/songs`, {
      data: { artist: `${seed.name} artist ${songNumber}`, title: `${seed.name} song ${songNumber}`, releaseYear: SONG_RELEASE_YEAR, youtubeId: `${seed.videoIdPrefix}${songNumber}`, color: SONG_COLOR },
      headers: await readHeaders(page),
    }));
    expect(songResponse.ok(), await songResponse.text()).toBeTruthy();
  }
  const renameResponse = await sendUntilAccepted(page, async () => page.request.patch(`${API_BASE_URL}/api/playlists/${playlist.id}`, { data: { name: seed.name }, headers: await readHeaders(page) }));
  expect(renameResponse.ok(), await renameResponse.text()).toBeTruthy();
  return playlist.id;
}
