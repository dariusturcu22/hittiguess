import { expect, test, type Page, type Route } from "@playwright/test";

import { FRONTEND_ORIGIN } from "./support/frontend-url";

const DESKTOP = { width: 1440, height: 900 };
const USER_ID = 11;
const OTHER_USER_ID = 12;
const SESSION_ID = 9;
const GROUP_ID = 12;
const ROUND_ID = 30;
const PLAYER_ID = 6;
const OTHER_PLAYER_ID = 7;
const HTTP_OK = 200;
const HTTP_NO_CONTENT = 204;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const CUSTOM_PLAYLIST = { id: 7, name: "Road Trip", songCount: 32, color: "cba6f7", previewYoutubeIds: [] };
const STARTING_TIMELINE = [
  { songId: 31, artist: "Sample artist", title: "First track", releaseYear: 1998, color: "89b4fa", position: 0 },
];
const GUESS_STATE = {
  roundId: ROUND_ID,
  artistCount: 2,
  correctArtistCount: 0,
  artistGuessingClosed: false,
  titleGuessed: false,
  titleCorrect: false,
  tokenEarned: false,
};
const TERMINATOR = "\0";
const BODY_SEPARATOR = "\n\n";
const STOMP_CONNECT_COMMANDS = new Set(["CONNECT", "STOMP"]);

interface FixtureState {
  userId: number;
  activeMembershipGroupId: number | null;
  groupStatus: "OPEN" | "LOCKED";
  groupDifficultyTier: string | null;
  customPlaylistSelected: boolean;
  sessionMissing: boolean;
  sessionDifficultyTier: string | null;
  activeSessionIds: Map<number, number>;
  groupMemberUserIds: Map<number, number[]>;
  capabilityGroupIds: number[];
  requests: string[];
}

function createState(): FixtureState {
  return {
    userId: USER_ID,
    activeMembershipGroupId: null,
    groupStatus: "OPEN",
    groupDifficultyTier: null,
    customPlaylistSelected: false,
    sessionMissing: false,
    sessionDifficultyTier: "HARD",
    activeSessionIds: new Map(),
    groupMemberUserIds: new Map(),
    capabilityGroupIds: [],
    requests: [],
  };
}

function groupDetail(state: FixtureState, groupId: number) {
  const memberUserIds = state.groupMemberUserIds.get(groupId) ?? [];
  return {
    id: groupId,
    joinCode: "ABCD",
    inviteCode: "WXYZ",
    status: state.groupStatus,
    djMode: "ROTATING",
    winConditionCardCount: 5,
    difficultyTier: state.groupDifficultyTier,
    playlists: state.customPlaylistSelected ? [CUSTOM_PLAYLIST] : [],
    members: memberUserIds.map((userId, index) => ({
      id: index + 1,
      userId,
      displayName: userId === USER_ID ? "Alex" : "Sam",
      isAdmin: index === 0,
      isConnected: true,
      isInVoice: false,
      audioCheckStatus: "NOT_SHARED",
    })),
  };
}

function sessionDetail(state: FixtureState) {
  return {
    id: SESSION_ID,
    groupId: GROUP_ID,
    winConditionCardCount: 5,
    djMode: "ROTATING",
    currentRoundNumber: 2,
    difficultyTier: state.sessionDifficultyTier,
    currentRound: {
      id: ROUND_ID,
      turnNumber: 3,
      roundNumber: 2,
      activePlayerId: PLAYER_ID,
      djPlayerId: OTHER_PLAYER_ID,
      status: "AWAITING_PLACEMENT",
    },
    players: [
      { id: PLAYER_ID, userId: USER_ID, displayName: "Alex", status: "ACTIVE", turnOrder: 0, timeline: STARTING_TIMELINE, tokenCount: 2 },
      { id: OTHER_PLAYER_ID, userId: OTHER_USER_ID, displayName: "Sam", status: "ACTIVE", turnOrder: 1, timeline: STARTING_TIMELINE, tokenCount: 2 },
    ],
  };
}

async function fulfillJson(route: Route, status: number, body?: unknown) {
  await route.fulfill({
    status,
    contentType: "application/json",
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: {
      "access-control-allow-origin": FRONTEND_ORIGIN,
      "access-control-allow-credentials": "true",
    },
  });
}

function parseRouteNumericId(path: string, prefix: string, suffix = ""): number | null {
  if (!path.startsWith(prefix) || !path.endsWith(suffix)) return null;
  const candidate = path.slice(prefix.length, path.length - suffix.length);
  return /^\d+$/.test(candidate) ? Number(candidate) : null;
}

async function installFixture(page: Page, state: FixtureState) {
  await page.setViewportSize(DESKTOP);
  await page.context().addCookies([{ name: "session_hint", value: "exit-rejoin-fixture", url: FRONTEND_ORIGIN }]);
  await page.routeWebSocket("**/ws", (socket) => {
    socket.onMessage((message) => {
      const [headersBlock] = message.toString().split(BODY_SEPARATOR);
      const [command] = headersBlock.split("\n");
      if (STOMP_CONNECT_COMMANDS.has(command)) {
        socket.send(`CONNECTED\nversion:1.2\nheart-beat:0,0\n\n${TERMINATOR}`);
      }
    });
  });
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const method = route.request().method();
    state.requests.push(`${method} ${path}`);

    if (path === "/api/users/me") {
      await fulfillJson(route, HTTP_OK, { id: state.userId, username: "Alex", role: "USER" });
      return;
    }
    if (path === "/api/groups/active") {
      if (state.activeMembershipGroupId === null) {
        await fulfillJson(route, HTTP_NO_CONTENT);
      } else {
        await fulfillJson(route, HTTP_OK, groupDetail(state, state.activeMembershipGroupId));
      }
      return;
    }
    const groupIdFromPath = parseRouteNumericId(path, "/api/groups/");
    if (groupIdFromPath !== null) {
      await fulfillJson(route, HTTP_OK, groupDetail(state, groupIdFromPath));
      return;
    }
    const capabilityGroupId = parseRouteNumericId(path, "/api/groups/", "/audio-capability");
    if (capabilityGroupId !== null && method === "POST") {
      const memberUserIds = state.groupMemberUserIds.get(capabilityGroupId) ?? [];
      state.capabilityGroupIds.push(capabilityGroupId);
      if (!memberUserIds.includes(state.userId)) {
        await fulfillJson(route, HTTP_FORBIDDEN, { message: "Not a member" });
        return;
      }
      await fulfillJson(route, HTTP_NO_CONTENT);
      return;
    }
    const activeSessionGroupId = parseRouteNumericId(path, "/api/sessions/groups/", "/active");
    if (activeSessionGroupId !== null) {
      const groupId = activeSessionGroupId;
      const activeSessionId = state.activeSessionIds.get(groupId);
      if (activeSessionId === undefined) {
        await fulfillJson(route, HTTP_NO_CONTENT);
      } else {
        await fulfillJson(route, HTTP_OK, { id: activeSessionId });
      }
      return;
    }
    if (path === `/api/sessions/${SESSION_ID}`) {
      if (state.sessionMissing) {
        await fulfillJson(route, HTTP_NOT_FOUND, { message: "Session not found" });
      } else {
        await fulfillJson(route, HTTP_OK, sessionDetail(state));
      }
      return;
    }
    if (path === `/api/sessions/${SESSION_ID}/leave` && method === "POST") {
      state.sessionMissing = true;
      state.activeMembershipGroupId = null;
      state.activeSessionIds.delete(GROUP_ID);
      state.groupMemberUserIds.set(GROUP_ID, [OTHER_USER_ID]);
      state.groupStatus = "LOCKED";
      await fulfillJson(route, HTTP_NO_CONTENT);
      return;
    }
    if (path === `/api/sessions/${SESSION_ID}/guess-state`) {
      await fulfillJson(route, HTTP_OK, GUESS_STATE);
      return;
    }
    if (path === `/api/groups/join` && method === "POST") {
      state.groupStatus = "OPEN";
      state.activeMembershipGroupId = GROUP_ID;
      state.groupMemberUserIds.set(GROUP_ID, [OTHER_USER_ID, state.userId]);
      state.groupDifficultyTier = null;
      state.customPlaylistSelected = false;
      await fulfillJson(route, HTTP_OK, groupDetail(state, GROUP_ID));
      return;
    }
    if (path === `/api/groups/invites/WXYZ/preview`) {
      await fulfillJson(route, HTTP_OK, { id: GROUP_ID, name: "Game night", memberCount: 2, memberNames: ["Sam", "Alex"] });
      return;
    }
    if (path.startsWith("/api/users/me/") || path.includes("/chat/messages") || path.includes("/playlists")) {
      await fulfillJson(route, HTTP_OK, []);
      return;
    }
    if (path.includes("/link-out") || path.includes("/import") || path.includes("/voice/")) {
      await fulfillJson(route, HTTP_NO_CONTENT);
      return;
    }
    await fulfillJson(route, HTTP_OK, {});
  });
}

test("session header shows the difficulty tier and leaving does not open earlier results", async ({ page }) => {
  const state = createState();
  state.activeMembershipGroupId = GROUP_ID;
  state.groupStatus = "LOCKED";
  state.customPlaylistSelected = true;
  state.activeSessionIds.set(GROUP_ID, SESSION_ID);
  state.groupMemberUserIds.set(GROUP_ID, [USER_ID, OTHER_USER_ID]);
  await installFixture(page, state);

  await page.goto(`/sessions/${SESSION_ID}`);
  await expect(page.getByText("Hard difficulty", { exact: true })).toBeVisible();
  await expect(page.getByText("Road Trip", { exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: "Leave game" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Leave game" }).click();
  await expect.poll(() => state.requests).toContain(`POST /api/sessions/${SESSION_ID}/leave`);
  await expect(page).toHaveURL(/\/playlists$/);
  expect(state.requests).not.toContain(`GET /api/sessions/groups/${GROUP_ID}/results`);
});

test("missing session with an active membership does not open earlier results", async ({ page }) => {
  const state = createState();
  state.activeMembershipGroupId = GROUP_ID;
  state.groupStatus = "OPEN";
  state.groupMemberUserIds.set(GROUP_ID, [USER_ID, OTHER_USER_ID]);
  state.sessionMissing = true;
  await installFixture(page, state);

  await page.goto(`/sessions/${SESSION_ID}`);
  await expect(page.getByText("This game has ended.", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/sessions/${SESSION_ID}$`));
  expect(state.requests).not.toContain(`GET /api/sessions/groups/${GROUP_ID}/results`);
});

test("rejoining by code clears the cached locked group and old session link", async ({ page }) => {
  const state = createState();
  state.activeMembershipGroupId = GROUP_ID;
  state.groupStatus = "LOCKED";
  state.activeSessionIds.set(GROUP_ID, SESSION_ID);
  state.groupMemberUserIds.set(GROUP_ID, [USER_ID, OTHER_USER_ID]);
  await installFixture(page, state);

  await page.goto(`/groups/${GROUP_ID}`);
  await expect(page).toHaveURL(new RegExp(`/sessions/${SESSION_ID}$`));

  await page.getByRole("button", { name: "Leave game" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Leave game" }).click();
  await expect(page).toHaveURL(/\/playlists$/);

  const requestsBeforeJoin = state.requests.length;
  await page.goto("/play");
  await page.getByRole("textbox", { name: "Game code" }).fill("ABCD");
  await page.getByRole("button", { name: "Join game" }).click();
  await expect(page).toHaveURL(new RegExp(`/groups/${GROUP_ID}$`));
  await expect(page.getByText("ABCD").first()).toBeVisible();
  expect(state.requests.slice(requestsBeforeJoin)).not.toContain(`GET /api/sessions/${SESSION_ID}`);
});

test("invite join reports audio capability only for the joined group", async ({ page }) => {
  const state = createState();
  state.groupMemberUserIds.set(GROUP_ID, [OTHER_USER_ID]);
  state.requests = [];
  await installFixture(page, state);
  await page.route("**/api/groups/join", async (route) => {
    state.requests.push("POST /api/groups/join");
    state.groupStatus = "OPEN";
    state.activeMembershipGroupId = GROUP_ID;
    state.groupMemberUserIds.set(GROUP_ID, [OTHER_USER_ID, state.userId]);
    await fulfillJson(route, HTTP_OK, groupDetail(state, GROUP_ID));
  });

  await page.goto("/groups/join/WXYZ");
  await page.getByRole("button", { name: "Join game" }).click();
  await expect(page).toHaveURL(new RegExp(`/groups/${GROUP_ID}$`));
  await expect.poll(() => state.capabilityGroupIds).toEqual([GROUP_ID]);

  const joinIndex = state.requests.indexOf("POST /api/groups/join");
  const capabilityIndex = state.requests.indexOf(`POST /api/groups/${GROUP_ID}/audio-capability`);
  expect(joinIndex).toBeGreaterThanOrEqual(0);
  expect(capabilityIndex).toBeGreaterThan(joinIndex);
});
