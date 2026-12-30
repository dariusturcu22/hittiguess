import { expect, type Page } from "@playwright/test";

import {
  GROUP_ID,
  GROUP_NAME,
  PLAYER_NAME,
  PLAYLIST_ID,
  PLAYLIST_NAME,
  SESSION_ID,
  SONG_TITLE,
  SOURCE_PLAYLIST_ID,
  SOURCE_PLAYLIST_NAME,
  SUMMARY_ID,
  UNVERIFIED_SONG_ID,
  type SessionState,
} from "./route-api-mock";

const READY_TIMEOUT_MILLISECONDS = 30_000;

export interface RouteCase {
  name: string;
  /** Path of the file under `app/` that renders the route. */
  pageFile: string;
  path: string;
  sessionState: SessionState;
  /** A navigation that the screen starts and that must stay pending so the screen stays up. */
  heldNavigationPath?: string;
  expectRendered: (page: Page) => Promise<void>;
}

async function expectVisible(page: Page, ...texts: (string | RegExp)[]) {
  for (const text of texts) {
    await expect(page.getByText(text).filter({ visible: true }).first()).toBeVisible({ timeout: READY_TIMEOUT_MILLISECONDS });
  }
}

async function expectHeading(page: Page, name: string | RegExp) {
  await expect(page.getByRole("heading", { name }).first()).toBeVisible({ timeout: READY_TIMEOUT_MILLISECONDS });
}

export const ROUTE_CASES = [
  { name: "landing", pageFile: "(marketing)/(landing)/page.tsx", path: "/", sessionState: "signedOut", expectRendered: (page) => expectHeading(page, /Prove it/) },
  { name: "about", pageFile: "(marketing)/about/page.tsx", path: "/about", sessionState: "signedOut", expectRendered: (page) => expectHeading(page, "About hittiguess") },
  { name: "credits", pageFile: "(marketing)/credits/page.tsx", path: "/credits", sessionState: "signedOut", expectRendered: (page) => expectHeading(page, "Credits & Licences") },
  { name: "contact", pageFile: "(marketing)/contact/page.tsx", path: "/contact", sessionState: "signedOut", expectRendered: (page) => expectHeading(page, /^Contact$/i) },
  { name: "copyright", pageFile: "(marketing)/copyright/page.tsx", path: "/copyright", sessionState: "signedOut", expectRendered: (page) => expectHeading(page, /^Copyright$/i) },
  { name: "legal", pageFile: "(marketing)/legal/page.tsx", path: "/legal", sessionState: "signedOut", expectRendered: (page) => expectHeading(page, /^Legal$/i) },
  { name: "privacy", pageFile: "(marketing)/privacy/page.tsx", path: "/privacy", sessionState: "signedOut", expectRendered: (page) => expectHeading(page, "Privacy Policy") },
  { name: "terms", pageFile: "(marketing)/terms/page.tsx", path: "/terms", sessionState: "signedOut", expectRendered: (page) => expectHeading(page, "Terms of Service") },
  { name: "login", pageFile: "(marketing)/(auth)/(credentials)/login/page.tsx", path: "/login", sessionState: "signedOut", expectRendered: (page) => expectHeading(page, "Welcome back") },
  { name: "register", pageFile: "(marketing)/(auth)/(credentials)/register/page.tsx", path: "/register", sessionState: "signedOut", expectRendered: (page) => expectHeading(page, "Sign up") },
  { name: "forgot-password", pageFile: "(marketing)/(auth)/forgot-password/page.tsx", path: "/forgot-password", sessionState: "signedOut", expectRendered: (page) => expectHeading(page, "Forgot password?") },
  { name: "reset-password", pageFile: "(marketing)/(auth)/reset-password/page.tsx", path: "/reset-password", sessionState: "signedOut", expectRendered: (page) => expectHeading(page, "Set a new password") },
  { name: "verify-email", pageFile: "(marketing)/(auth)/verify-email/page.tsx", path: "/verify-email", sessionState: "signedOut", expectRendered: (page) => expectHeading(page, "Link expired") },
  { name: "oauth2-redirect", pageFile: "(marketing)/(auth)/oauth2/redirect/page.tsx", path: "/oauth2/redirect", sessionState: "idle", heldNavigationPath: "/play", expectRendered: (page) => expectVisible(page, /Signing you in/) },
  { name: "not-found", pageFile: "not-found.tsx", path: "/missing-route-for-screenshot-check", sessionState: "idle", expectRendered: (page) => expectHeading(page, "Page Not Found") },
  { name: "play", pageFile: "(app)/play/page.tsx", path: "/play", sessionState: "idle", expectRendered: (page) => expectHeading(page, "Enter code") },
  { name: "playlists", pageFile: "(app)/playlists/page.tsx", path: "/playlists", sessionState: "idle", expectRendered: async (page) => { await expectHeading(page, "Your playlists"); await expectVisible(page, PLAYLIST_NAME); } },
  { name: "explore", pageFile: "(app)/explore/page.tsx", path: "/explore", sessionState: "idle", expectRendered: async (page) => { await expectHeading(page, /^Explore$/); await expectVisible(page, PLAYLIST_NAME); } },
  { name: "playlist-detail", pageFile: "(app)/playlists/[playlistId]/page.tsx", path: `/playlists/${PLAYLIST_ID}`, sessionState: "idle", expectRendered: (page) => expectVisible(page, "9 Oct 2026", SONG_TITLE) },
  { name: "playlist-edit", pageFile: "(app)/playlists/[playlistId]/edit/page.tsx", path: `/playlists/${PLAYLIST_ID}/edit`, sessionState: "idle", expectRendered: (page) => expectVisible(page, "Title color") },
  { name: "song-add", pageFile: "(app)/playlists/[playlistId]/songs/add/page.tsx", path: `/playlists/${PLAYLIST_ID}/songs/add`, sessionState: "idle", expectRendered: async (page) => { await expectHeading(page, "Add songs"); await expectVisible(page, SONG_TITLE); } },
  { name: "song-detail", pageFile: "(app)/playlists/[playlistId]/songs/[songId]/page.tsx", path: `/playlists/${PLAYLIST_ID}/songs/${UNVERIFIED_SONG_ID}`, sessionState: "idle", expectRendered: (page) => expect(page.getByRole("button", { name: /save/i })).toBeVisible({ timeout: READY_TIMEOUT_MILLISECONDS }) },
  { name: "import-source", pageFile: "(app)/playlists/[playlistId]/import/page.tsx", path: `/playlists/${PLAYLIST_ID}/import`, sessionState: "idle", expectRendered: (page) => expectHeading(page, "Import playlist") },
  { name: "import-youtube", pageFile: "(app)/playlists/[playlistId]/import/youtube/page.tsx", path: `/playlists/${PLAYLIST_ID}/import/youtube`, sessionState: "idle", expectRendered: (page) => expectHeading(page, "Import from YouTube") },
  { name: "import-from-playlist", pageFile: "(app)/playlists/[playlistId]/import/from-playlist/page.tsx", path: `/playlists/${PLAYLIST_ID}/import/from-playlist`, sessionState: "idle", expectRendered: async (page) => { await expectHeading(page, "Import from a playlist"); await expectVisible(page, SOURCE_PLAYLIST_NAME); } },
  { name: "import-confirm", pageFile: "(app)/playlists/[playlistId]/import/from-playlist/[sourceId]/page.tsx", path: `/playlists/${PLAYLIST_ID}/import/from-playlist/${SOURCE_PLAYLIST_ID}`, sessionState: "idle", expectRendered: async (page) => { await expectHeading(page, "Ready to import"); await expectVisible(page, SOURCE_PLAYLIST_NAME); } },
  { name: "history", pageFile: "(app)/history/page.tsx", path: "/history", sessionState: "idle", expectRendered: async (page) => { await expectHeading(page, "Game history"); await expect(page.getByRole("link", { name: /View results for/ }).first()).toBeVisible({ timeout: READY_TIMEOUT_MILLISECONDS }); } },
  { name: "history-detail", pageFile: "(app)/history/[summaryId]/page.tsx", path: `/history/${SUMMARY_ID}`, sessionState: "idle", expectRendered: (page) => expectHeading(page, GROUP_NAME) },
  { name: "settings", pageFile: "(app)/settings/page.tsx", path: "/settings", sessionState: "idle", expectRendered: async (page) => { await expectHeading(page, "Settings"); await expect(page.getByLabel("Name", { exact: true })).toHaveValue(PLAYER_NAME, { timeout: READY_TIMEOUT_MILLISECONDS }); } },
  { name: "lobby", pageFile: "(app)/groups/[groupId]/page.tsx", path: `/groups/${GROUP_ID}`, sessionState: "inLobby", expectRendered: (page) => expect(page.getByRole("button", { name: "Settings" })).toBeVisible({ timeout: READY_TIMEOUT_MILLISECONDS }) },
  { name: "game", pageFile: "(app)/sessions/[sessionId]/page.tsx", path: `/sessions/${SESSION_ID}`, sessionState: "inGame", expectRendered: (page) => expectVisible(page, "Your turn") },
  { name: "results", pageFile: "(app)/sessions/[sessionId]/results/page.tsx", path: `/sessions/${SESSION_ID}/results`, sessionState: "inLobby", expectRendered: async (page) => { await expectHeading(page, `${PLAYER_NAME} wins`); await expect(page.getByText(`${PLAYER_NAME} wins with 8 cards`)).toBeAttached(); } },
  { name: "session-tv", pageFile: "(app)/sessions/[sessionId]/tv/page.tsx", path: `/sessions/${SESSION_ID}/tv`, sessionState: "inGame", expectRendered: (page) => expectVisible(page, /Round \d+/) },
  { name: "join-group", pageFile: "(join)/groups/join/[inviteCode]/page.tsx", path: "/groups/join/invite-code", sessionState: "idle", expectRendered: async (page) => { await expectHeading(page, /You['’]re invited/); await expectVisible(page, /2 members/); } },
  { name: "guest-join", pageFile: "(join)/join/page.tsx", path: "/join", sessionState: "signedOut", expectRendered: (page) => expectHeading(page, "Enter code") },
  { name: "join-playlist", pageFile: "(join)/playlists/join/[inviteCode]/page.tsx", path: "/playlists/join/invite-code", sessionState: "idle", expectRendered: async (page) => { await expectHeading(page, /You['’]re invited/); await expectVisible(page, PLAYLIST_NAME); } },
  { name: "admin-dashboard", pageFile: "(app)/admin/page.tsx", path: "/admin", sessionState: "idle", expectRendered: async (page) => { await expectHeading(page, "Dashboard"); await expectVisible(page, "Fully verified"); } },
  { name: "admin-backfill-queue", pageFile: "(app)/admin/backfill-queue/page.tsx", path: "/admin/backfill-queue", sessionState: "idle", expectRendered: async (page) => { await expectHeading(page, "Backfill queue"); await expectVisible(page, "MusicBrainz"); } },
  { name: "admin-queue-stage", pageFile: "(app)/admin/backfill-queue/[stage]/page.tsx", path: "/admin/backfill-queue/musicbrainz", sessionState: "idle", expectRendered: async (page) => { await expectHeading(page, "MusicBrainz queue"); await expectVisible(page, /A considerably long song title/); } },
  { name: "admin-songs", pageFile: "(app)/admin/songs/page.tsx", path: "/admin/songs", sessionState: "idle", expectRendered: async (page) => { await expectHeading(page, "Song catalog"); await expect(page.getByText("Legacy track").first()).toBeAttached({ timeout: READY_TIMEOUT_MILLISECONDS }); } },
  { name: "admin-recheck", pageFile: "(app)/admin/songs/recheck/page.tsx", path: "/admin/songs/recheck", sessionState: "idle", expectRendered: async (page) => { await expectHeading(page, "Recheck songs"); await expectVisible(page, /A considerably long song title/); } },
  { name: "admin-audit", pageFile: "(app)/admin/audit/page.tsx", path: "/admin/audit", sessionState: "idle", expectRendered: async (page) => { await expectHeading(page, "Admin audit log"); await expectVisible(page, /A considerably long song title/); } },
  { name: "admin-reports", pageFile: "(app)/admin/reports/page.tsx", path: "/admin/reports", sessionState: "idle", expectRendered: async (page) => { await expectHeading(page, "Report review queue"); await expectVisible(page, /A considerably long song title/); } },
] as const satisfies readonly RouteCase[];

export type RouteName = (typeof ROUTE_CASES)[number]["name"];
