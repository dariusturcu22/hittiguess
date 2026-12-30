import { expect, test, type Browser, type Page } from "@playwright/test";

import { sendUntilAccepted, SIGNED_IN_HEADING } from "./support/real-accounts";

const ADMIN_ACCOUNT = {
  email: "test-agent-1@hittiguess.local",
  password: "HittiguessTestAgent1!2026",
};
const MEMBER_ACCOUNT = {
  email: "test-agent-2@hittiguess.local",
  password: "HittiguessTestAgent2!2026",
};
const MEMBER_DISPLAY_NAME = "Batch E lobby member";
const CHAT_MESSAGE = "Batch E realtime chat check";
const LIVE_CONNECTION_TEXT = "Live";
const LOGIN_PATH = "/login";
const GROUPS_PATH = "/api/groups";
const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";
const GROUP_CLEANUP_TIMEOUT_MILLISECONDS = 10_000;
const PLAYLISTS_API_PATH = "/api/users/me/playlists";
const SONG_COLOR = "a6e3a1";
const LOBBY_PLAYER_COUNT = 2;
const WIN_CONDITION_CARD_COUNT = 5;
// A session needs a song per card every player could win with.
const MINIMUM_GAMEPLAY_SONG_COUNT = LOBBY_PLAYER_COUNT * WIN_CONDITION_CARD_COUNT;
const FIRST_SONG_RELEASE_YEAR = 1990;
const SONG_NUMBER_WIDTH = 2;
const RESULTS_SESSION_ID = 777;
const RESULTS_GROUP_ID = 888;
const SESSION_API_PATH = `/api/sessions/${RESULTS_SESSION_ID}`;
const RESULTS_API_PATH = `/api/sessions/groups/${RESULTS_GROUP_ID}/results`;
const RESULTS_FILE_NAME = `hittiguess-results-${RESULTS_SESSION_ID}.csv`;
const GAMEPLAY_SESSION_ID = 779;
const GAMEPLAY_SESSION_API_PATH = `/api/sessions/${GAMEPLAY_SESSION_ID}`;
const CURRENT_USER_API_PATH = "/api/users/me";
const LINK_OUT_API_PATH = `/api/sessions/${GAMEPLAY_SESSION_ID}/link-out`;
// A short window, about what a 900px-tall screen shows at 150% zoom.
const SHORT_VIEWPORT = { width: 1280, height: 600 };
const DESKTOP_VIEWPORTS = [
  { width: 1366, height: 768 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];
const APP_SCROLL_CONTAINER_SELECTOR = ".bg-dotted";
const SETTLE_TIMEOUT_MILLISECONDS = 5_000;
const VIEWPORT_EDGE_TOLERANCE_PIXELS = 0.5;
const LOBBY_FOOTER_ACTIONS = ["Start game", "Leave lobby"];
const LOBBY_URL = /\/groups\/\d+/;
const LOBBY_OPEN_TIMEOUT_MILLISECONDS = 5_000;
const LOBBY_RETRY_WAIT_MILLISECONDS = 5_000;
const REQUEST_LIMIT_TEST_TIMEOUT_MILLISECONDS = 150_000;
const PLAYER_ID = 10;
const DJ_ID = 20;
const ROUND_ID = 4000;

interface TestAccount {
  email: string;
  password: string;
}

interface GroupResponse {
  id: number;
  inviteCode: string;
}

interface PlaylistResponse {
  id: number;
}

function apiUrl(path: string): string {
  return `${API_BASE_URL}${path}`;
}

// The (app) layout wraps every page in a single scroll container. A game route that fits
// the viewport leaves its scrollHeight at the container's own clientHeight.
async function appScrollMeasurements(page: Page): Promise<{ scrollHeight: number; clientHeight: number }> {
  return page.locator(APP_SCROLL_CONTAINER_SELECTOR).first().evaluate((element) => ({
    scrollHeight: element.scrollHeight,
    clientHeight: element.clientHeight,
  }));
}

// The entrance of a page can stick out for a frame, so the check repeats until it settles.
async function expectNoVerticalScroll(page: Page, label: string): Promise<void> {
  await expect(async () => {
    const measurements = await appScrollMeasurements(page);
    expect(measurements.scrollHeight, label).toBeLessThanOrEqual(measurements.clientHeight);
  }).toPass({ timeout: SETTLE_TIMEOUT_MILLISECONDS });
}

// A scaled game stage can land an element's edge a fraction of a pixel past the
// viewport, which IntersectionObserver reports as a ratio just under 1. This measures
// the button's own box instead, with a half-pixel allowance for that rounding.
async function expectButtonFullyOnScreen(page: Page, buttonName: string): Promise<void> {
  const button = page.getByRole("button", { name: buttonName });
  await expect.poll(async () => {
    const buttonBox = await button.boundingBox();
    const viewport = page.viewportSize();
    if (!buttonBox || !viewport) return Number.POSITIVE_INFINITY;
    return Math.max(
      -buttonBox.x,
      -buttonBox.y,
      buttonBox.x + buttonBox.width - viewport.width,
      buttonBox.y + buttonBox.height - viewport.height,
    );
  }, { message: `${buttonName} should stay fully on screen` }).toBeLessThanOrEqual(VIEWPORT_EDGE_TOLERANCE_PIXELS);
}

async function csrfHeaders(page: Page): Promise<Record<string, string>> {
  const csrfCookie = (await page.context().cookies(API_BASE_URL)).find(
    (cookie) => cookie.name === "XSRF-TOKEN",
  );
  return csrfCookie ? { "X-XSRF-TOKEN": csrfCookie.value } : {};
}

async function login(browser: Browser, account: TestAccount): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();

  await page.goto(LOGIN_PATH);
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("heading", { name: SIGNED_IN_HEADING })).toBeVisible();

  return page;
}

async function leaveActiveGroup(page: Page): Promise<void> {
  const activeGroupResponse = await page.request.get(apiUrl(`${GROUPS_PATH}/active`));
  const activeGroupBody = await activeGroupResponse.text();
  if (activeGroupResponse.ok() && activeGroupBody.trim()) {
    const activeGroup = JSON.parse(activeGroupBody) as GroupResponse;
    await page.request.post(apiUrl(`${GROUPS_PATH}/${activeGroup.id}/leave`), {
      headers: await csrfHeaders(page),
      timeout: GROUP_CLEANUP_TIMEOUT_MILLISECONDS,
    });
    await page.reload();
  }
}

async function createGroupFromSidebar(page: Page): Promise<GroupResponse> {
  await leaveActiveGroup(page);
  await page.goto("/play");
  // The tests share one account, so the request limit can refuse a new lobby for up to a minute.
  await expect(async () => {
    await page.getByRole("button", { name: "Start lobby" }).click();
    await page.waitForURL(LOBBY_URL, { timeout: LOBBY_OPEN_TIMEOUT_MILLISECONDS });
  }).toPass({ intervals: [LOBBY_RETRY_WAIT_MILLISECONDS] });
  const response = await page.request.get(apiUrl(`${GROUPS_PATH}/active`));
  expect(response.ok(), `${response.status()} ${await response.text()}`).toBeTruthy();
  return response.json() as Promise<GroupResponse>;
}

async function joinGroup(page: Page, inviteCode: string): Promise<void> {
  const response = await page.request.post(apiUrl(`${GROUPS_PATH}/join`), {
    data: { inviteCode, displayName: MEMBER_DISPLAY_NAME },
    headers: await csrfHeaders(page),
  });
  expect(response.ok(), `${response.status()} ${await response.text()}`).toBeTruthy();
}

async function configurePlayablePlaylist(page: Page, groupId: number): Promise<void> {
  const playlistResponse = await sendUntilAccepted(page, async () => page.request.post(apiUrl(PLAYLISTS_API_PATH), {
    headers: await csrfHeaders(page),
  }));
  expect(playlistResponse.ok()).toBeTruthy();
  const playlist = await playlistResponse.json() as PlaylistResponse;
  const songs = Array.from({ length: MINIMUM_GAMEPLAY_SONG_COUNT }, (unusedEntry, songIndex) => {
    const songNumber = String(songIndex + 1).padStart(SONG_NUMBER_WIDTH, "0");
    return {
      artist: `Batch E artist ${songNumber}`,
      title: `Batch E song ${songNumber}`,
      releaseYear: FIRST_SONG_RELEASE_YEAR + songIndex,
      youtubeId: `batchEsng${songNumber}`,
    };
  });
  for (const song of songs) {
    const songResponse = await sendUntilAccepted(page, async () => page.request.post(apiUrl(`/api/playlists/${playlist.id}/songs`), {
      data: { ...song, color: SONG_COLOR },
      headers: await csrfHeaders(page),
    }));
    expect(songResponse.ok(), await songResponse.text()).toBeTruthy();
  }
  const settingsResponse = await page.request.patch(apiUrl(`${GROUPS_PATH}/${groupId}/settings`), {
    data: { playlistIds: [playlist.id], djMode: "ROTATING", winConditionCardCount: WIN_CONDITION_CARD_COUNT },
    headers: await csrfHeaders(page),
  });
  expect(settingsResponse.ok()).toBeTruthy();
}

async function leaveGroup(page: Page, groupId: number): Promise<void> {
  await sendUntilAccepted(page, async () => page.request.post(apiUrl(`${GROUPS_PATH}/${groupId}/leave`), {
    timeout: GROUP_CLEANUP_TIMEOUT_MILLISECONDS,
    headers: await csrfHeaders(page),
  }));
}

test.describe.configure({ mode: "serial", timeout: REQUEST_LIMIT_TEST_TIMEOUT_MILLISECONDS });

test("group lobby joins members, persists settings, relays chat, and starts the game", async ({ browser }) => {
  const [adminPage, memberPage] = await Promise.all([
    login(browser, ADMIN_ACCOUNT),
    login(browser, MEMBER_ACCOUNT),
  ]);
  let groupId: number | undefined;

  try {
    await leaveActiveGroup(memberPage);
    const group = await createGroupFromSidebar(adminPage);
    groupId = group.id;
    await joinGroup(memberPage, group.inviteCode);

    await Promise.all([
      adminPage.goto(`/groups/${group.id}`),
      memberPage.goto(`/groups/${group.id}`),
    ]);
    await expect(adminPage.getByRole("heading", { name: "Lobby" })).toBeVisible();
    await expect(memberPage.getByText(MEMBER_DISPLAY_NAME)).toBeVisible();

    await adminPage.getByRole("button", { name: "Settings", exact: true }).click();
    await adminPage.getByRole("button", { name: "Rotating" }).click();
    await adminPage.getByRole("button", { name: "Save", exact: true }).click();
    await expect(adminPage.getByRole("button", { name: "Settings", exact: true })).toBeVisible();

    await adminPage.getByRole("button", { name: "Chat" }).click();
    await expect(
      adminPage.locator("aside", { hasText: "Chat" }).getByText(LIVE_CONNECTION_TEXT),
    ).toBeVisible();
    await adminPage.getByPlaceholder("Type a message...").fill(CHAT_MESSAGE);
    await adminPage.getByRole("button", { name: "Send message" }).click();

    await memberPage.getByRole("button", { name: "Chat" }).click();
    await expect(memberPage.getByText(CHAT_MESSAGE)).toBeVisible();

    await configurePlayablePlaylist(adminPage, group.id);
    await adminPage.reload();
    await adminPage.getByRole("button", { name: "Start game" }).click();
    // Everyone in one room hears the same speaker, so no audio check comes first.
    await expect(adminPage).toHaveURL(/\/sessions\/\d+$/);
  } finally {
    if (groupId !== undefined) {
      await Promise.allSettled([
        leaveGroup(memberPage, groupId),
        leaveGroup(adminPage, groupId),
      ]);
    }
    await Promise.all([adminPage.context().close(), memberPage.context().close()]);
  }
});

test("lobby keeps its footer actions on screen in a short or zoomed window", async ({ browser }) => {
  const page = await login(browser, ADMIN_ACCOUNT);
  let groupId: number | undefined;

  try {
    const group = await createGroupFromSidebar(page);
    groupId = group.id;
    await page.setViewportSize(SHORT_VIEWPORT);
    await expect(page.getByRole("heading", { name: "Lobby" })).toBeVisible();

    for (const footerAction of LOBBY_FOOTER_ACTIONS) {
      await expectButtonFullyOnScreen(page, footerAction);
    }
  } finally {
    if (groupId !== undefined) {
      await leaveGroup(page, groupId);
    }
    await page.context().close();
  }
});

test("lobby fits every desktop viewport without vertical scrolling", async ({ browser }, testInfo) => {
  const page = await login(browser, ADMIN_ACCOUNT);
  let groupId: number | undefined;

  try {
    const group = await createGroupFromSidebar(page);
    groupId = group.id;

    for (const viewport of DESKTOP_VIEWPORTS) {
      await page.setViewportSize(viewport);
      await expect(page.getByRole("heading", { name: "Lobby" })).toBeVisible();

      await expectNoVerticalScroll(page, `${viewport.width}x${viewport.height}`);

      for (const footerAction of LOBBY_FOOTER_ACTIONS) {
        await expectButtonFullyOnScreen(page, footerAction);
      }

      await page.screenshot({ path: testInfo.outputPath(`lobby-${viewport.width}x${viewport.height}.png`) });
    }
  } finally {
    if (groupId !== undefined) {
      await leaveGroup(page, groupId);
    }
    await page.context().close();
  }
});

test("results screen exports the final ranking", async ({ browser }) => {
  const page = await login(browser, ADMIN_ACCOUNT);
  const session = {
    id: RESULTS_SESSION_ID,
    groupId: RESULTS_GROUP_ID,
    status: "COMPLETED",
    djMode: "ROTATING",
    winConditionCardCount: 5,
    currentRoundNumber: 4,
    players: [],
  };
  const results = {
    groupId: RESULTS_GROUP_ID,
    cardCountRanking: [
      { playerId: 1, displayName: "Winner", cardCount: 5, rank: 1 },
      { playerId: 2, displayName: "Runner up", cardCount: 3, rank: 2 },
    ],
    mostArtistsGuessed: [{ playerId: 1, displayName: "Winner", value: 4 }],
    mostTitlesGuessed: [{ playerId: 2, displayName: "Runner up", value: 3 }],
  };

  try {
    await page.route(`**${SESSION_API_PATH}`, (route) => route.fulfill({ json: session }));
    await page.route(`**${RESULTS_API_PATH}`, (route) => route.fulfill({ json: results }));
    await page.goto(`/sessions/${RESULTS_SESSION_ID}/results`);
    // The development badge sits over the top right corner, where the download button is.
    await page.addStyleTag({ content: "nextjs-portal { display: none; }" });

    await expect(page.getByRole("heading", { name: /win(s|ners)?$/i })).toBeVisible();
    await page.getByRole("button", { name: "Download results" }).click();
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download CSV" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe(RESULTS_FILE_NAME);
  } finally {
    await page.context().close();
  }
});

test("gameplay shell renders placement, betting, and DJ link-out states", async ({ browser }) => {
  const page = await login(browser, ADMIN_ACCOUNT);
  // A placement round that is already open. The round intro drains against the
  // placement deadline, so a deadline in the past dismisses it at once.
  const roundPlacementEndsAt = new Date().toISOString();
  const player = {
    id: PLAYER_ID,
    userId: PLAYER_ID,
    displayName: "Player one",
    tokenCount: 2,
    timeline: [{ songId: 100, title: "Anchor", releaseYear: 1999, position: 0 }],
  };
  const dj = {
    id: DJ_ID,
    userId: DJ_ID,
    displayName: "DJ two",
    tokenCount: 1,
    timeline: [{ songId: 200, title: "Second anchor", releaseYear: 2004, position: 0 }],
  };
  const baseSession = {
    id: GAMEPLAY_SESSION_ID,
    groupId: RESULTS_GROUP_ID,
    status: "IN_PROGRESS",
    djMode: "ROTATING",
    winConditionCardCount: 5,
    currentRoundNumber: 4,
  };

  try {
    await page.route(`**${CURRENT_USER_API_PATH}`, (route) => route.fulfill({ json: { id: PLAYER_ID } }));
    await page.route(`**${GAMEPLAY_SESSION_API_PATH}`, (route) => route.fulfill({ json: {
      ...baseSession,
      players: [player, dj],
      currentRound: { roundNumber: 4, activePlayerId: PLAYER_ID, djPlayerId: DJ_ID, status: "AWAITING_PLACEMENT", placementEndsAt: roundPlacementEndsAt },
    } }));
    await page.goto(`/sessions/${GAMEPLAY_SESSION_ID}`);
    const card = page.getByRole("button", { name: "Your card. Choose a timeline position." });
    await expect(card).toBeVisible();
    await page.getByRole("button", { name: "Open chat" }).click();
    await expect(page.getByRole("heading", { name: "Chat" })).toBeVisible();
    await page.getByRole("complementary").getByRole("button", { name: "Close chat" }).click();
    await card.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Lock in answer" })).toBeVisible();

    await page.unroute(`**${GAMEPLAY_SESSION_API_PATH}`);
    await page.route(`**${GAMEPLAY_SESSION_API_PATH}`, (route) => route.fulfill({ json: {
      ...baseSession,
      players: [player, dj],
      currentRound: { roundNumber: 4, activePlayerId: DJ_ID, djPlayerId: DJ_ID, status: "BETTING" },
    } }));
    await page.reload();
    await expect(page.getByRole("button", { name: /^Bet (before|after|between|on)/ }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Skip bet" })).toBeVisible();

    await page.unroute(`**${CURRENT_USER_API_PATH}`);
    await page.route(`**${CURRENT_USER_API_PATH}`, (route) => route.fulfill({ json: { id: DJ_ID } }));
    await page.unroute(`**${GAMEPLAY_SESSION_API_PATH}`);
    await page.route(`**${GAMEPLAY_SESSION_API_PATH}`, (route) => route.fulfill({ json: {
      ...baseSession,
      players: [player, dj],
      currentRound: { id: ROUND_ID, roundNumber: 4, activePlayerId: PLAYER_ID, djPlayerId: DJ_ID, status: "AWAITING_PLACEMENT", placementEndsAt: roundPlacementEndsAt },
    } }));
    await page.route(`**${LINK_OUT_API_PATH}`, (route) => route.fulfill({
      json: { roundId: ROUND_ID, watchUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" },
    }));
    await page.goto(`/sessions/${GAMEPLAY_SESSION_ID}`);
    // The share happens in the audio check before the session, so the DJ gets the link at once.
    await expect(page.getByRole("link", { name: "Open on YouTube to play" })).toBeVisible();
  } finally {
    await page.context().close();
  }
});

test("gameplay session fits every desktop viewport without vertical scrolling", async ({ browser }, testInfo) => {
  const page = await login(browser, ADMIN_ACCOUNT);
  const player = {
    id: PLAYER_ID,
    userId: PLAYER_ID,
    displayName: "Player one",
    tokenCount: 2,
    timeline: [{ songId: 100, title: "Anchor", releaseYear: 1999, position: 0 }],
  };
  const dj = {
    id: DJ_ID,
    userId: DJ_ID,
    displayName: "DJ two",
    tokenCount: 1,
    timeline: [{ songId: 200, title: "Second anchor", releaseYear: 2004, position: 0 }],
  };
  const baseSession = {
    id: GAMEPLAY_SESSION_ID,
    groupId: RESULTS_GROUP_ID,
    status: "IN_PROGRESS",
    djMode: "ROTATING",
    winConditionCardCount: 5,
    currentRoundNumber: 4,
  };

  try {
    await page.route(`**${CURRENT_USER_API_PATH}`, (route) => route.fulfill({ json: { id: PLAYER_ID } }));
    await page.route(`**${GAMEPLAY_SESSION_API_PATH}`, (route) => route.fulfill({ json: {
      ...baseSession,
      players: [player, dj],
      currentRound: { roundNumber: 4, turnNumber: 2, activePlayerId: PLAYER_ID, djPlayerId: DJ_ID, status: "AWAITING_PLACEMENT" },
    } }));

    for (const viewport of DESKTOP_VIEWPORTS) {
      await page.setViewportSize(viewport);
      await page.goto(`/sessions/${GAMEPLAY_SESSION_ID}`);
      await expect(page.getByRole("button", { name: "Your card. Choose a timeline position." })).toBeVisible();

      await expectNoVerticalScroll(page, `${viewport.width}x${viewport.height}`);

      await expectButtonFullyOnScreen(page, "Leave game");

      await page.screenshot({ path: testInfo.outputPath(`gameplay-${viewport.width}x${viewport.height}.png`) });
    }
  } finally {
    await page.context().close();
  }
});

const PHONE_VIEWPORT = { width: 390, height: 844 };
const WIDE_DESKTOP_VIEWPORT = { width: 1440, height: 900 };

test("lobby shows the phone remote-play notice on a phone and hides it on desktop", async ({ browser }) => {
  const page = await login(browser, ADMIN_ACCOUNT);
  let groupId: number | undefined;

  try {
    const group = await createGroupFromSidebar(page);
    groupId = group.id;
    const settingsResponse = await page.request.patch(apiUrl(`${GROUPS_PATH}/${group.id}/settings`), {
      data: { playMode: "REMOTE" },
      headers: await csrfHeaders(page),
    });
    expect(settingsResponse.ok(), await settingsResponse.text()).toBeTruthy();
    const notice = page.getByTestId("phone-remote-notice");

    await page.setViewportSize(PHONE_VIEWPORT);
    await expect(notice).toBeVisible();

    await page.setViewportSize(WIDE_DESKTOP_VIEWPORT);
    await expect(notice).toBeHidden();
  } finally {
    if (groupId !== undefined) {
      await leaveGroup(page, groupId);
    }
    await page.context().close();
  }
});
