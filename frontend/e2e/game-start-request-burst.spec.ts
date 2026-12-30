import { expect, test, type Browser, type Page } from "@playwright/test";

import { sendUntilAccepted, SIGNED_IN_HEADING } from "./support/real-accounts";

const ACCOUNTS = [
  { email: "test-agent-1@hittiguess.local", password: "HittiguessTestAgent1!2026" },
  { email: "test-agent-2@hittiguess.local", password: "HittiguessTestAgent2!2026" },
  { email: "test-agent-3@hittiguess.local", password: "HittiguessTestAgent3!2026" },
];
const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";
const GROUPS_PATH = "/api/groups";
const PLAYLISTS_API_PATH = "/api/users/me/playlists";
const FIRST_MEMBER_NAME = "Burst member 1";
const LATE_MEMBER_NAME = "Burst member 2";
const SONG_COLOR = "89b4fa";
const FIRST_PLAYLIST_SONG_COUNT = 10;
const SONG_RATE_LIMIT_WINDOW_MILLISECONDS = 61_000;
const REQUEST_BUCKET_REFILL_MILLISECONDS = 61_000;
const PLAYER_COUNT = ACCOUNTS.length;
const FIRST_SONG_RELEASE_YEAR = 1980;
const SONG_NUMBER_WIDTH = 2;
const WIN_CONDITION_CARD_COUNT = 5;
const REQUIRED_SONG_COUNT = PLAYER_COUNT * WIN_CONDITION_CARD_COUNT;
const TOO_MANY_REQUESTS_STATUS = 429;
const SOCKET_SETTLE_MILLISECONDS = 2_000;
const TRAILING_REFETCH_MILLISECONDS = 4_000;
const GAME_START_TIMEOUT_MILLISECONDS = 60_000;
const FULL_TEST_TIMEOUT_MILLISECONDS = GAME_START_TIMEOUT_MILLISECONDS * 6;
const SESSION_URL_PATTERN = /\/sessions\/\d+$/;
const SESSION_READ_PATTERN = /\/api\/sessions\/\d+$/;
const GROUP_READ_PATTERN = /\/api\/groups\/(active|\d+)$/;
// The per-user limit is 60 requests a minute. Three players must stay far below it, because every
// player added to the lobby used to add refetches for every other player.
const MAXIMUM_REQUESTS_PER_PLAYER = 30;
const MAXIMUM_GROUP_READS_PER_PLAYER = 6;
const MAXIMUM_SESSION_READS_PER_PLAYER = 4;

interface GroupResponse { id: number; inviteCode: string; }
interface CountedRequest { method: string; path: string; status: number; }

function apiUrl(path: string): string {
  return `${API_BASE_URL}${path}`;
}

async function csrfHeaders(page: Page): Promise<Record<string, string>> {
  const csrfCookie = (await page.context().cookies(API_BASE_URL)).find((cookie) => cookie.name === "XSRF-TOKEN");
  return csrfCookie ? { "X-XSRF-TOKEN": csrfCookie.value } : {};
}

// A headless browser cannot open the screen picker. The stub hands the app a stream with a tone so its own sound test passes.
function installAudioShareStub() {
  const toneHertz = 440;
  const toneGain = 0.5;
  navigator.mediaDevices.getDisplayMedia = async () => {
    const audioContext = new AudioContext();
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    const destination = audioContext.createMediaStreamDestination();
    oscillator.frequency.value = toneHertz;
    gain.gain.value = toneGain;
    oscillator.connect(gain).connect(destination);
    oscillator.start();
    await audioContext.resume();
    const canvas = document.createElement("canvas");
    canvas.getContext("2d");
    return new MediaStream([...destination.stream.getAudioTracks(), ...canvas.captureStream().getVideoTracks()]);
  };
}

async function login(browser: Browser, account: { email: string; password: string }): Promise<Page> {
  const context = await browser.newContext();
  await context.addInitScript(installAudioShareStub);
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("heading", { name: SIGNED_IN_HEADING })).toBeVisible();
  return page;
}

async function leaveActiveGroup(page: Page): Promise<void> {
  const response = await page.request.get(apiUrl(`${GROUPS_PATH}/active`));
  const body = await response.text();
  if (response.ok() && body.trim()) {
    const group = JSON.parse(body) as GroupResponse;
    await page.request.post(apiUrl(`${GROUPS_PATH}/${group.id}/leave`), { headers: await csrfHeaders(page) });
  }
}

async function joinGroup(memberPage: Page, group: GroupResponse, displayName: string): Promise<void> {
  const joinResponse = await memberPage.request.post(apiUrl(`${GROUPS_PATH}/join`), {
    data: { inviteCode: group.inviteCode, displayName },
    headers: await csrfHeaders(memberPage),
  });
  expect(joinResponse.ok(), await joinResponse.text()).toBeTruthy();
}

async function ensureBurstPlaylist(adminPage: Page, seed: { name: string; firstSongNumber: number; songCount: number }): Promise<{ id: number; wasCreated: boolean }> {
  const listResponse = await adminPage.request.get(apiUrl(PLAYLISTS_API_PATH));
  const playlists = await listResponse.json() as { id: number; name: string; songCount: number }[];
  const existing = playlists.find((playlist) => playlist.name === seed.name && playlist.songCount >= seed.songCount);
  if (existing) return { id: existing.id, wasCreated: false };
  const playlist = await (await adminPage.request.post(apiUrl(PLAYLISTS_API_PATH), { headers: await csrfHeaders(adminPage) })).json() as { id: number };
  const renameResponse = await adminPage.request.patch(apiUrl(`/api/playlists/${playlist.id}`), { data: { name: seed.name }, headers: await csrfHeaders(adminPage) });
  expect(renameResponse.ok(), await renameResponse.text()).toBeTruthy();
  for (let songIndex = 0; songIndex < seed.songCount; songIndex++) {
    const songNumber = String(seed.firstSongNumber + songIndex).padStart(SONG_NUMBER_WIDTH, "0");
    const songResponse = await sendUntilAccepted(adminPage, async () => adminPage.request.post(apiUrl(`/api/playlists/${playlist.id}/songs`), {
      data: { artist: `Burst artist ${songNumber}`, title: `Burst song ${songNumber}`, releaseYear: FIRST_SONG_RELEASE_YEAR + seed.firstSongNumber + songIndex, youtubeId: `burstSong${songNumber}`, color: SONG_COLOR },
      headers: await csrfHeaders(adminPage),
    }));
    expect(songResponse.ok(), await songResponse.text()).toBeTruthy();
  }
  return { id: playlist.id, wasCreated: true };
}

// Each seeded playlist stays in the local database for later runs. Song creation allows ten requests
// a minute for each user, so a second new playlist waits for the next window.
async function burstPlaylistIds(adminPage: Page): Promise<number[]> {
  const first = await ensureBurstPlaylist(adminPage, { name: "Burst start songs A", firstSongNumber: 1, songCount: FIRST_PLAYLIST_SONG_COUNT });
  if (first.wasCreated) await adminPage.waitForTimeout(SONG_RATE_LIMIT_WINDOW_MILLISECONDS);
  const second = await ensureBurstPlaylist(adminPage, { name: "Burst start songs B", firstSongNumber: FIRST_PLAYLIST_SONG_COUNT + 1, songCount: REQUIRED_SONG_COUNT - FIRST_PLAYLIST_SONG_COUNT });
  return [first.id, second.id];
}

async function seedGroup(adminPage: Page, firstMemberPage: Page): Promise<GroupResponse> {
  const groupResponse = await adminPage.request.post(apiUrl(GROUPS_PATH), { data: {}, headers: await csrfHeaders(adminPage) });
  expect(groupResponse.ok(), await groupResponse.text()).toBeTruthy();
  const group = await groupResponse.json() as GroupResponse;
  await joinGroup(firstMemberPage, group, FIRST_MEMBER_NAME);
  const playlistIds = await burstPlaylistIds(adminPage);
  const settingsResponse = await adminPage.request.patch(apiUrl(`${GROUPS_PATH}/${group.id}/settings`), {
    data: { playlistIds, playMode: "REMOTE", djMode: "ROTATING", winConditionCardCount: WIN_CONDITION_CARD_COUNT },
    headers: await csrfHeaders(adminPage),
  });
  expect(settingsResponse.ok()).toBeTruthy();
  return group;
}

function countApiRequests(page: Page): CountedRequest[] {
  const counted: CountedRequest[] = [];
  page.on("response", (response) => {
    const url = new URL(response.url());
    if (!response.url().startsWith(API_BASE_URL) || !url.pathname.startsWith("/api/")) return;
    counted.push({ method: response.request().method(), path: url.pathname, status: response.status() });
  });
  return counted;
}

function describeRequests(requests: CountedRequest[], playerIndex: number): string {
  return `player ${playerIndex + 1}: ${requests.length} requests, ${requests.map((request) => `${request.method} ${request.path} ${request.status}`).join(", ")}`;
}

function assertNoRateLimiting(countedRequests: CountedRequest[][]): void {
  countedRequests.forEach((requests, playerIndex) => {
    expect(requests.filter((request) => request.status === TOO_MANY_REQUESTS_STATUS), describeRequests(requests, playerIndex)).toHaveLength(0);
  });
}

function assertRequestBudget(countedRequests: CountedRequest[][]): void {
  assertNoRateLimiting(countedRequests);
  countedRequests.forEach((requests, playerIndex) => {
    const summary = describeRequests(requests, playerIndex);
    test.info().annotations.push({ type: "request count", description: summary });
    expect(requests.length, summary).toBeLessThanOrEqual(MAXIMUM_REQUESTS_PER_PLAYER);
    expect(requests.filter((request) => request.method === "GET" && GROUP_READ_PATTERN.test(request.path)).length, summary).toBeLessThanOrEqual(MAXIMUM_GROUP_READS_PER_PLAYER);
    expect(requests.filter((request) => request.method === "GET" && SESSION_READ_PATTERN.test(request.path)).length, summary).toBeLessThanOrEqual(MAXIMUM_SESSION_READS_PER_PLAYER);
  });
}

test("game start from the lobby to the first turn stays far below the request limit", async ({ browser }) => {
  test.setTimeout(FULL_TEST_TIMEOUT_MILLISECONDS);
  const pages = await Promise.all(ACCOUNTS.map((account) => login(browser, account)));
  for (const page of pages) await leaveActiveGroup(page);
  const [adminPage, firstMemberPage, lateMemberPage] = pages;
  const group = await seedGroup(adminPage, firstMemberPage);
  const countedRequests = pages.map(countApiRequests);
  // The limit is a per-user bucket that earlier requests and earlier runs have drained.
  await adminPage.waitForTimeout(REQUEST_BUCKET_REFILL_MILLISECONDS);

  try {
    await Promise.all([adminPage.goto(`/groups/${group.id}`), firstMemberPage.goto(`/groups/${group.id}`)]);
    for (const page of [adminPage, firstMemberPage]) await expect(page.getByRole("heading", { name: "Lobby" })).toBeVisible();
    await adminPage.waitForTimeout(SOCKET_SETTLE_MILLISECONDS);
    await joinGroup(lateMemberPage, group, LATE_MEMBER_NAME);
    await lateMemberPage.goto(`/groups/${group.id}`);
    await expect(lateMemberPage.getByRole("heading", { name: "Lobby" })).toBeVisible();
    await expect(adminPage.getByText(LATE_MEMBER_NAME)).toBeVisible();
    await adminPage.waitForTimeout(SOCKET_SETTLE_MILLISECONDS);

    await adminPage.getByRole("button", { name: "Start game" }).click();
    for (const page of pages) await expect(page.getByRole("heading", { name: "Audio check" })).toBeVisible();
    for (const page of pages) {
      await page.getByRole("button", { name: "Share your audio" }).click();
      await expect(page.locator('li[data-audio-status="OK"]').first()).toBeVisible();
    }
    await expect(adminPage.getByText(`${PLAYER_COUNT} of ${PLAYER_COUNT} players ready`)).toBeVisible();
    await adminPage.getByRole("button", { name: "Start game" }).click();
    await Promise.all(pages.map((page) => page.waitForURL(SESSION_URL_PATTERN, { timeout: GAME_START_TIMEOUT_MILLISECONDS })));
    for (const page of pages) await expect(page.getByRole("heading", { level: 1, name: "Round 1" })).toBeVisible({ timeout: GAME_START_TIMEOUT_MILLISECONDS });
    await adminPage.waitForTimeout(TRAILING_REFETCH_MILLISECONDS);

    assertRequestBudget(countedRequests);
  } catch (error) {
    // A burst that trips the limit also stalls the screens, so name the limit first.
    assertNoRateLimiting(countedRequests);
    throw error;
  } finally {
    for (const page of pages) await leaveActiveGroup(page);
    await Promise.all(pages.map((page) => page.context().close()));
  }
});
