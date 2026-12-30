import { expect, test, type Page } from "@playwright/test";

import { FRONTEND_ORIGIN } from "./support/frontend-url";

const API_PATTERN = "**/api/**";
const VIEWPORTS = [
  { name: "phone-320", width: 320, height: 800 },
  { name: "phone-390", width: 390, height: 844 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "landscape-844x390", width: 844, height: 390 },
  { name: "laptop-1280x650", width: 1280, height: 650 },
  { name: "desktop-1440", width: 1440, height: 900 },
];
const GROUP_ID = 1;
const PLAYLIST_ID = 7;
const OWNER_USER_ID = 11;
const MEMBER_USER_ID = 12;
const MEMBER_ID = 2;
const EDGE_TOLERANCE_PIXELS = 1;
const SETTLE_TIMEOUT_MILLISECONDS = 5_000;
const PLAYLISTS = [
  { id: PLAYLIST_ID, name: "Midnight Radio", color: "cba6f7", songCount: 2, ownedByCurrentUser: true, previewYoutubeIds: [] },
  { id: 8, name: "Road Trip", color: "89b4fa", songCount: 1, ownedByCurrentUser: false, previewYoutubeIds: [] },
];
const [PRIMARY_PLAYLIST, SECONDARY_PLAYLIST] = PLAYLISTS;
const PUBLIC_PLAYLISTS = [
  { ...PRIMARY_PLAYLIST, owner: { id: OWNER_USER_ID, username: "Alex" } },
  { ...SECONDARY_PLAYLIST, owner: { id: MEMBER_USER_ID, username: "Sam" } },
];
const SONGS = [
  { id: 31, title: "Sample track", artists: [{ name: "Sample artist", role: "MAIN" }], releaseYear: 1999, youtubeId: "video-one", verificationStatus: "VERIFIED", durationSeconds: 210 },
  { id: 32, title: "Legacy track", artists: [{ name: "Another artist", role: "MAIN" }], releaseYear: 2001, youtubeId: "video-two", verificationStatus: "UNVERIFIED", durationSeconds: 198 },
];
const PLAYLIST_MEMBERS = [
  { userId: OWNER_USER_ID, username: "Alex", displayName: "Alex", owner: true, canRead: true, canWrite: true, canDelete: true, joinedAt: "2026-10-09T10:00:00Z" },
  { userId: MEMBER_USER_ID, username: "Sam", displayName: "Sam", owner: false, canRead: true, canWrite: false, canDelete: false, joinedAt: "2026-10-09T10:01:00Z" },
];
const LOBBY_MEMBERS = [
  { id: 1, userId: OWNER_USER_ID, displayName: "Alex", isAdmin: true, isConnected: true, isInVoice: false, joinedAt: "2026-10-09T10:00:00Z" },
  { id: MEMBER_ID, userId: MEMBER_USER_ID, displayName: "Sam", isAdmin: false, isConnected: true, isInVoice: false, joinedAt: "2026-10-09T10:01:00Z" },
];
const SUMMARY = {
  id: 7, groupName: "Group ABCD", startedAt: "2026-10-09T10:00:00Z", endedAt: "2026-10-09T10:01:00Z",
  mode: "DIFFICULTY", difficultyTier: "MEDIUM", winTargetCards: 1, participantCount: 2, turnsPlayed: 1,
  endingReason: "TARGET_REACHED", rulesVersion: "full-pass-v1",
  participants: [
    { id: 1, userId: OWNER_USER_ID, displayName: "Alex", participationStatus: "FINISHED", finalCardCount: 1, cardRank: 1, artistRank: 1, titleRank: 1, isWinner: true, placementAttempts: 1, correctPlacements: 1, titleAttempts: 1, correctTitles: 1, artistAttempts: 1, correctArtists: 1, betsPlaced: 0, betsWon: 0 },
  ],
};
const STATISTICS = { gamesPlayed: 1, wins: 1, interruptedGames: 0, placementAttempts: 1, correctPlacements: 1, correctTitles: 1, correctArtists: 1 };

async function fixture(page: Page) {
  await page.addInitScript(() => localStorage.setItem("theme", "light"));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route(API_PATTERN, async (route) => {
    const path = new URL(route.request().url()).pathname;
    const group = { id: GROUP_ID, joinCode: "ABCD", inviteCode: "group-invite", status: "OPEN", djMode: "ROTATING", winConditionCardCount: 5, difficultyTier: "MEDIUM", members: LOBBY_MEMBERS, playlists: [PRIMARY_PLAYLIST] };
    let body: unknown = [];
    let status = 200;
    if (path === "/api/users/me") body = { id: OWNER_USER_ID, username: "Alex", email: "alex@example.com", role: "USER" };
    else if (path === "/api/users/me/statistics") body = STATISTICS;
    else if (path === "/api/users/me/history") body = { items: [SUMMARY], page: 0, pageSize: 20, total: 1 };
    else if (path === `/api/users/me/history/${SUMMARY.id}`) body = SUMMARY;
    else if (path === "/api/users/me/playlists") body = PLAYLISTS;
    else if (path === "/api/users/me/saved-playlists") body = [];
    else if (path === "/api/groups/active") { status = 204; body = undefined; }
    else if (path === `/api/groups/${GROUP_ID}` || path.endsWith("/settings")) body = group;
    else if (path === "/api/playlists/public") body = { items: PUBLIC_PLAYLISTS, page: 0, size: 24, totalElements: PUBLIC_PLAYLISTS.length, hasMore: false };
    else if (path === `/api/playlists/${PLAYLIST_ID}`) body = { ...PRIMARY_PLAYLIST, ownerId: OWNER_USER_ID, inviteCode: "MIDNIGHT", createdAt: "2026-10-09T10:00:00Z", members: PLAYLIST_MEMBERS, previewYoutubeIds: [], needsReviewCount: 0 };
    else if (path === `/api/playlists/${PLAYLIST_ID}/songs`) body = { items: SONGS, page: 0, size: 50, totalElements: SONGS.length, hasMore: false };
    else if (path === `/api/playlists/${PLAYLIST_ID}/members`) body = PLAYLIST_MEMBERS;
    else if (path === "/api/songs/recommended") body = { songs: SONGS, page: 0, size: 20, hasMore: false };
    else if (path === "/api/songs/search") body = SONGS;
    else if (path.endsWith("/chat/messages")) body = [];
    else if (path.includes("/active") || path.includes("/import")) { status = 204; body = undefined; }
    await route.fulfill({ status, contentType: "application/json", body: body === undefined ? undefined : JSON.stringify(body), headers: { "access-control-allow-origin": FRONTEND_ORIGIN, "access-control-allow-credentials": "true" } });
  });
}

// The first frame after a load still has the wide layout, so the check repeats until the page settles.
async function expectNoOverflowAndControlsInside(page: Page, label: string) {
  await expect(async () => expectControlsInsideNow(page, label)).toPass({ timeout: SETTLE_TIMEOUT_MILLISECONDS });
}

async function expectControlsInsideNow(page: Page, label: string) {
  const measurements = await page.evaluate((tolerance) => {
    const viewportWidth = window.innerWidth;
    // A row that scrolls sideways, like the title colors, keeps the rest of its controls within reach.
    const isInsideSidewaysScroller = (element: HTMLElement) => {
      for (let ancestor = element.parentElement; ancestor && ancestor !== document.body; ancestor = ancestor.parentElement) {
        if (["auto", "scroll"].includes(getComputedStyle(ancestor).overflowX) && ancestor.scrollWidth > ancestor.clientWidth) return true;
      }
      return false;
    };
    const overflowingControls: string[] = [];
    for (const element of document.querySelectorAll<HTMLElement>("button, a, input, select, textarea")) {
      if (!element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
      const rectangle = element.getBoundingClientRect();
      if (rectangle.width === 0 || rectangle.height === 0) continue;
      if (isInsideSidewaysScroller(element)) continue;
      if (rectangle.left < -tolerance || rectangle.right > viewportWidth + tolerance) {
        const name = (element.getAttribute("aria-label") || element.textContent || element.getAttribute("placeholder") || element.tagName).trim().replace(/\s+/g, " ").slice(0, 60);
        overflowingControls.push(`${element.tagName.toLowerCase()}[${name}] left=${Math.round(rectangle.left)} right=${Math.round(rectangle.right)}`);
      }
    }
    return { documentWidth: document.documentElement.scrollWidth, viewportWidth, overflowingControls };
  }, EDGE_TOLERANCE_PIXELS);
  expect(measurements.documentWidth, `${label}: document overflows horizontally`).toBeLessThanOrEqual(measurements.viewportWidth + EDGE_TOLERANCE_PIXELS);
  expect(measurements.overflowingControls, `${label}: controls outside viewport`).toEqual([]);
}

for (const viewport of VIEWPORTS) {
  test(`${viewport.name}: known blocked pages stay inside the viewport`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await fixture(page);

    await page.goto("/");
    await expect(page.getByRole("heading", { name: /PLACE IT/ })).toBeVisible();
    await expectNoOverflowAndControlsInside(page, `${viewport.name} landing`);

    await page.goto("/verify-email");
    await expect(page.getByRole("heading", { name: "Link expired" })).toBeVisible();
    await expectNoOverflowAndControlsInside(page, `${viewport.name} verify-email`);

    await page.context().addCookies([{ name: "session_hint", value: "viewport-sweep-fixture", url: FRONTEND_ORIGIN }]);
    await page.goto("/missing-page-for-viewport-sweep");
    await expect(page.getByRole("heading", { name: /Page Not Found/i })).toBeVisible();
    await expectNoOverflowAndControlsInside(page, `${viewport.name} not-found`);

    await page.goto("/playlists");
    await expect(page.getByRole("heading", { name: "Your playlists" })).toBeVisible();
    await expectNoOverflowAndControlsInside(page, `${viewport.name} library`);

    await page.goto("/explore");
    await expect(page.getByRole("heading", { name: "Explore", exact: true })).toBeVisible();
    await expectNoOverflowAndControlsInside(page, `${viewport.name} explore`);

    await page.goto(`/playlists/${PLAYLIST_ID}`);
    await expect(page.getByText("9 Oct 2026")).toBeVisible();
    await expectNoOverflowAndControlsInside(page, `${viewport.name} playlist detail`);

    await page.goto(`/playlists/${PLAYLIST_ID}/edit`);
    await expect(page.getByText("Title color")).toBeVisible();
    await expectNoOverflowAndControlsInside(page, `${viewport.name} playlist edit`);

    await page.goto(`/playlists/${PLAYLIST_ID}/songs/add`);
    await expect(page.getByRole("heading", { name: "Add songs" })).toBeVisible();
    await expect(page.getByText("Sample track", { exact: true })).toBeVisible();
    await expectNoOverflowAndControlsInside(page, `${viewport.name} add song`);

    await page.goto(`/playlists/${PLAYLIST_ID}/import/from-playlist`);
    await expect(page.getByText("Road Trip", { exact: true }).first()).toBeVisible();
    await expectNoOverflowAndControlsInside(page, `${viewport.name} import from playlist`);

    await page.goto("/history");
    await expect(page.getByRole("heading", { name: "Game history" })).toBeVisible();
    await expect(page.getByText("1 minute", { exact: false }).first()).toBeVisible();
    await expectNoOverflowAndControlsInside(page, `${viewport.name} history`);

    await page.goto(`/groups/${GROUP_ID}`);
    await expect(page.getByRole("button", { name: "Settings" })).toBeVisible();
    await page.getByRole("button", { name: "Settings" }).click();
    await expect(page.getByRole("spinbutton", { name: "Cards to win" })).toBeVisible();
    await expectNoOverflowAndControlsInside(page, `${viewport.name} lobby settings`);
  });
}
