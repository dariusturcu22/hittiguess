import type { Page, Route } from "@playwright/test";

export const GROUP_ID = 4;
export const SESSION_ID = 9;
export const PLAYLIST_ID = 7;
export const SOURCE_PLAYLIST_ID = 8;
export const UNVERIFIED_SONG_ID = 32;
export const SUMMARY_ID = 7;
export const PLAYLIST_NAME = "Midnight Radio";
export const SOURCE_PLAYLIST_NAME = "Road Trip";
export const SONG_TITLE = "Sample track";
export const GROUP_NAME = "Group ABCD";
export const PLAYER_NAME = "Alex";

const OTHER_PLAYER_NAME = "Sam";
export const USER_ID = 11;
export const OTHER_USER_ID = 12;
export const PLAYER_ID = 6;
export const OTHER_PLAYER_ID = 7;
const VERIFIED_SONG_ID = 31;
const FIXED_TIMESTAMP = "2026-10-09T10:00:00Z";
const COUNTDOWN_MILLISECONDS = 600_000;
const HTTP_OK = 200;
const HTTP_NO_CONTENT = 204;
const HTTP_UNAUTHORIZED = 401;
const HTTP_NOT_FOUND = 404;

export type SessionState = "signedOut" | "idle" | "inLobby" | "inGame";

const MEMBERS = [
  { id: 1, userId: USER_ID, displayName: PLAYER_NAME, isAdmin: true, isConnected: true, isInVoice: false, joinedAt: FIXED_TIMESTAMP },
  { id: 2, userId: OTHER_USER_ID, displayName: OTHER_PLAYER_NAME, isAdmin: false, isConnected: true, isInVoice: false, joinedAt: FIXED_TIMESTAMP },
];

const PLAYLISTS = [
  { id: PLAYLIST_ID, name: PLAYLIST_NAME, color: "cba6f7", songCount: 2, ownedByCurrentUser: true, previewYoutubeIds: [] },
  { id: SOURCE_PLAYLIST_ID, name: SOURCE_PLAYLIST_NAME, color: "89b4fa", songCount: 2, ownedByCurrentUser: false, previewYoutubeIds: [] },
];

const SONGS = [
  { id: VERIFIED_SONG_ID, title: SONG_TITLE, artists: [{ name: "Sample artist", role: "MAIN" }], releaseYear: 1999, youtubeId: "video-one", verificationStatus: "VERIFIED", durationSeconds: 210 },
  { id: UNVERIFIED_SONG_ID, title: "Legacy track", artists: [{ name: "Another artist", role: "MAIN" }], releaseYear: 2001, youtubeId: "video-two", verificationStatus: "UNVERIFIED", durationSeconds: 198 },
];

const PLAYLIST_MEMBERS = [
  { userId: USER_ID, username: PLAYER_NAME, displayName: PLAYER_NAME, owner: true, canRead: true, canWrite: true, canDelete: true, joinedAt: FIXED_TIMESTAMP },
  { userId: OTHER_USER_ID, username: OTHER_PLAYER_NAME, displayName: OTHER_PLAYER_NAME, owner: false, canRead: true, canWrite: false, canDelete: false, joinedAt: FIXED_TIMESTAMP },
];

function playlistDetail(playlistId: number) {
  const playlist = PLAYLISTS.find((candidate) => candidate.id === playlistId);
  return { ...playlist, ownerId: USER_ID, inviteCode: "MIDNIGHT", createdAt: FIXED_TIMESTAMP, members: PLAYLIST_MEMBERS, songs: SONGS, previewYoutubeIds: [], needsReviewCount: 0 };
}

const SUMMARY = {
  id: SUMMARY_ID, groupName: GROUP_NAME, startedAt: FIXED_TIMESTAMP, endedAt: "2026-10-09T10:24:00Z",
  mode: "DIFFICULTY", difficultyTier: "MEDIUM", winTargetCards: 8, participantCount: 2, turnsPlayed: 14,
  endingReason: "TARGET_REACHED", rulesVersion: "full-pass-v1",
  participants: [
    { id: 1, userId: USER_ID, displayName: PLAYER_NAME, participationStatus: "FINISHED", finalCardCount: 8, cardRank: 1, artistRank: 1, titleRank: 1, isWinner: true, placementAttempts: 9, correctPlacements: 8, titleAttempts: 4, correctTitles: 3, artistAttempts: 5, correctArtists: 4, betsPlaced: 2, betsWon: 1 },
    { id: 2, userId: OTHER_USER_ID, displayName: OTHER_PLAYER_NAME, participationStatus: "FINISHED", finalCardCount: 4, cardRank: 2, artistRank: 2, titleRank: 2, isWinner: false, placementAttempts: 7, correctPlacements: 4, titleAttempts: 2, correctTitles: 1, artistAttempts: 2, correctArtists: 1, betsPlaced: 1, betsWon: 0 },
  ],
};

const STATISTICS = { gamesPlayed: 12, wins: 7, interruptedGames: 1, placementAttempts: 96, correctPlacements: 71, correctTitles: 30, correctArtists: 42 };

const TIMELINE = [
  { songId: VERIFIED_SONG_ID, artist: "Sample artist", title: "First track", releaseYear: 1998, color: "89b4fa", position: 0 },
  { songId: UNVERIFIED_SONG_ID, artist: "Another artist", title: "Second track", releaseYear: 2003, color: "a6e3a1", position: 1 },
];

export function gameSession(timelineCardCount?: number) {
  const timeline = timelineCardCount === undefined
    ? TIMELINE
    : Array.from({ length: timelineCardCount }, (_, index) => {
        const template = TIMELINE[index % TIMELINE.length];
        return { ...template, songId: template.songId + index * TIMELINE.length, position: index };
      });
  return {
    id: SESSION_ID,
    groupId: GROUP_ID,
    status: "IN_PROGRESS",
    winConditionCardCount: 8,
    djMode: "ROTATING",
    currentRoundNumber: 2,
    currentRound: {
      id: 30,
      turnNumber: 3,
      roundNumber: 2,
      activePlayerId: PLAYER_ID,
      djPlayerId: OTHER_PLAYER_ID,
      status: "AWAITING_PLACEMENT",
      placementEndsAt: new Date(Date.now() + COUNTDOWN_MILLISECONDS).toISOString(),
    },
    players: [
      { id: PLAYER_ID, userId: USER_ID, displayName: PLAYER_NAME, status: "ACTIVE", turnOrder: 0, timeline, tokenCount: 2 },
      { id: OTHER_PLAYER_ID, userId: OTHER_USER_ID, displayName: OTHER_PLAYER_NAME, status: "ACTIVE", turnOrder: 1, timeline, tokenCount: 2 },
    ],
  };
}

const RESULTS = {
  groupId: GROUP_ID,
  cardCountRanking: [
    { playerId: PLAYER_ID, displayName: PLAYER_NAME, cardCount: 8, rank: 1 },
    { playerId: OTHER_PLAYER_ID, displayName: OTHER_PLAYER_NAME, cardCount: 4, rank: 2 },
  ],
  mostArtistsGuessed: [{ playerId: PLAYER_ID, displayName: PLAYER_NAME, value: 4 }],
  mostTitlesGuessed: [{ playerId: OTHER_PLAYER_ID, displayName: OTHER_PLAYER_NAME, value: 3 }],
};

const PIPELINE_STAGES = ["YOUTUBE_METADATA", "MUSICBRAINZ", "DISCOGS", "WIKIDATA", "WIKIPEDIA", "LLM_RECONCILIATION", "EMBEDDING"].map((stage) => ({
  stage, state: "RUNNING", waiting: 120, inProgress: 2, retrying: 1, doneToday: 431, failed: 3, currentDelayMs: 1100,
  averageResponseMs: 840, estimatedDrainSeconds: 3600, waitingDue: 100, waitingScheduled: 20, averageQueueWaitMs: 5400,
  jobsPerMinute: 32, sourceRequestMs: 620, concurrencyLimit: 2, finishedLastHour: 190,
}));

const QUEUE_OVERVIEW = { stages: PIPELINE_STAGES, stagesEnabled: true, youtubeUnitsRemaining: 7200, youtubeReserveUnits: 2000, youtubeBackfillLimited: false, estimatedDrainSeconds: 5400 };

const TOKEN_USAGE = { calls: 1240, inputTokens: 482_000, outputTokens: 96_000, estimatedCostUsd: 0.42 };

const PLAYER_COUNT = { estimatedPlayers: 42, accounts: 30, guestDevices: 12, testAccounts: [{ userId: 3, username: "hittiguess-test-agent-1" }] };
const USAGE_DAYS = Array.from({ length: 30 }, (unusedDay, dayIndex) => ({
  date: new Date(Date.UTC(2026, 11, 2 + dayIndex)).toISOString().slice(0, "2026-12-02".length),
  gamesStarted: dayIndex % 7, gamesFinished: dayIndex % 5, signIns: 4 + (dayIndex % 9), failedSignIns: dayIndex % 3, playlistsCreated: dayIndex % 2,
}));
const DASHBOARD = {
  songs: { verified: 12_480, needsReview: 342, inQueue: 1205, processing: 4, error: 17, total: 14_048 },
  queue: { waiting: 1205, inProgress: 4 },
  usage: {
    youtube: { unitsUsedToday: 2800, dailyLimit: 10_000, unitsRemaining: 7200, resetsAt: "2026-10-10T07:00:00Z" },
    deepInfra: { provider: "DEEPINFRA", today: TOKEN_USAGE, month: TOKEN_USAGE },
    openAi: { provider: "OPENAI", today: TOKEN_USAGE, month: TOKEN_USAGE },
    estimatedCostTodayUsd: 0.84,
    estimatedCostMonthUsd: 18.2,
    pricesVerifiedOn: "2026-10-01",
  },
  pipeline: QUEUE_OVERVIEW,
};

const LONG_ADMIN_TITLE = "A considerably long song title used to stress the table";

const CATALOG_PAGE = {
  items: [
    { id: "catalog-1", songId: VERIFIED_SONG_ID, youtubeId: "video-one", title: LONG_ADMIN_TITLE, artists: ["Sample artist", "Another artist"], releaseYear: 1999, status: "VERIFIED", pipeline: "FULL", createdAt: FIXED_TIMESTAMP, addedBy: PLAYER_NAME, addedByKind: "USER" },
    { id: "catalog-2", songId: UNVERIFIED_SONG_ID, youtubeId: "video-two", title: "Legacy track", artists: ["Another artist"], releaseYear: 2001, status: "NEEDS_REVIEW", pipeline: "LEGACY", createdAt: FIXED_TIMESTAMP, addedByKind: "LEGACY" },
  ],
  page: 0, size: 20, totalElements: 2, totalPages: 1,
  counts: { all: 2, verified: 1, needsReview: 1, inQueue: 0, processing: 0, error: 0, proposedYear: 0 },
};

const RECHECK_PAGE = {
  items: [{ songId: VERIFIED_SONG_ID, title: LONG_ADMIN_TITLE, artists: ["Sample artist", "Another artist"], releaseYear: 1999, verificationStatus: "VERIFIED", inActiveGame: false, lastCheckedAt: FIXED_TIMESTAMP }],
  page: 0, size: 50, totalElements: 1, hasMore: false,
};

const BATCH_PAGE = {
  items: [{ id: 1, kind: "PLAYLIST", label: LONG_ADMIN_TITLE, createdAt: FIXED_TIMESTAMP, total: 40, waiting: 10, inProgress: 2, done: 26, failed: 2, cancelled: 0, skippedDuplicates: 3, estimatedDrainSeconds: 600 }],
  page: 0, size: 20, totalElements: 1, totalPages: 1,
};

const JOB_PAGE = {
  items: [{ id: 1, runId: 1, youtubeId: "video-one", title: LONG_ADMIN_TITLE, lane: "USER", stage: "MUSICBRAINZ", status: "WAITING", queuedAt: FIXED_TIMESTAMP, attempts: 0, maxAttempts: 3, artists: ["Sample artist"] }],
  page: 0, size: 20, totalElements: 1, totalPages: 1,
};

const REVIEW_QUEUE = [
  {
    songId: VERIFIED_SONG_ID, songTitle: LONG_ADMIN_TITLE, artistName: "Sample artist", releaseYear: 1999,
    verificationStatus: "VERIFIED", priorityTier: "HIGH", openReportCount: 2, reportsConverge: false, confirmationCount: 2,
    openReports: [{ reportId: 1, reporterId: OTHER_USER_ID, message: "The year looks wrong.", suggestedCorrectYear: 1998, sources: "https://example.test/source", createdAt: FIXED_TIMESTAMP }, { reportId: 2, reason: "BROKEN_LINK", message: "The DJ skipped this song during a game. Reason: Broken link", createdAt: FIXED_TIMESTAMP }],
  },
];

const AUDIT_LOG_PAGE = {
  items: [{ id: 1, actorUserId: USER_ID, actorUsername: PLAYER_NAME, action: "SONG_UPDATE", targetType: "SONG", targetId: "1", detail: LONG_ADMIN_TITLE, createdAt: FIXED_TIMESTAMP }],
  page: 0, size: 50, totalElements: 1, totalPages: 1,
};

function apiResponses(sessionState: SessionState, timelineCardCount?: number, playMode?: string): Record<string, unknown> {
  const group = { id: GROUP_ID, joinCode: "ABCD", inviteCode: "group-invite", status: sessionState === "inGame" ? "LOCKED" : "OPEN", djMode: "ROTATING", winConditionCardCount: 8, difficultyTier: "MEDIUM", members: MEMBERS, playlists: PLAYLISTS, playMode };
  const songPage = { items: SONGS, page: 0, size: 50, totalElements: SONGS.length, hasMore: false };

  return {
    "/api/users/me": { id: USER_ID, username: PLAYER_NAME, email: "alex@example.test", provider: "LOCAL", role: "ADMIN", twoFactorEnabled: true },
    [`/api/users/${USER_ID}/avatar`]: undefined,
    "/api/users/me/statistics": STATISTICS,
    "/api/users/me/history": { items: [SUMMARY], page: 0, pageSize: 20, total: 1 },
    [`/api/users/me/history/${SUMMARY_ID}`]: SUMMARY,
    "/api/users/me/playlists": PLAYLISTS,
    "/api/users/me/saved-playlists": [],
    "/api/enums/countries": [],
    "/api/groups/active": sessionState === "idle" ? undefined : group,
    [`/api/groups/${GROUP_ID}`]: group,
    [`/api/groups/${GROUP_ID}/song-check`]: { availableSongCount: 48, requiredSongCount: 48, playerCount: 2, enoughSongs: true },
    [`/api/groups/${GROUP_ID}/chat/messages`]: [],
    [`/api/groups/${GROUP_ID}/voice/turn-credentials`]: { iceServers: [] },
    [`/api/groups/${GROUP_ID}/audio-capability`]: undefined,
    "/api/groups/invites/invite-code/preview": { memberCount: MEMBERS.length, members: MEMBERS },
    "/api/playlists/invites/invite-code/preview": { name: PLAYLIST_NAME, color: "cba6f7", songCount: SONGS.length, members: PLAYLIST_MEMBERS },
    "/api/playlists/public": { items: PLAYLISTS.map((playlist) => ({ ...playlist, owner: { id: OTHER_USER_ID, username: OTHER_PLAYER_NAME } })), page: 0, size: 24, totalElements: PLAYLISTS.length, hasMore: false },
    [`/api/playlists/${PLAYLIST_ID}`]: playlistDetail(PLAYLIST_ID),
    [`/api/playlists/${SOURCE_PLAYLIST_ID}`]: playlistDetail(SOURCE_PLAYLIST_ID),
    [`/api/playlists/${PLAYLIST_ID}/songs`]: songPage,
    [`/api/playlists/${SOURCE_PLAYLIST_ID}/songs`]: songPage,
    [`/api/playlists/${PLAYLIST_ID}/songs/${UNVERIFIED_SONG_ID}`]: SONGS.find((song) => song.id === UNVERIFIED_SONG_ID),
    [`/api/playlists/${PLAYLIST_ID}/members`]: PLAYLIST_MEMBERS,
    [`/api/playlists/${PLAYLIST_ID}/cover`]: undefined,
    [`/api/playlists/${PLAYLIST_ID}/import-jobs/active`]: undefined,
    "/api/songs/recommended": { songs: SONGS, page: 0, size: 20, hasMore: false },
    [`/api/sessions/${SESSION_ID}`]: gameSession(timelineCardCount),
    [`/api/sessions/${SESSION_ID}/device`]: {},
    [`/api/sessions/${SESSION_ID}/guess-state`]: { roundId: 30, artistCount: 1, correctArtistCount: 0, artistGuessingClosed: false, titleGuessed: false, titleCorrect: false, tokenEarned: false },
    [`/api/sessions/groups/${GROUP_ID}/active`]: sessionState === "inGame" ? { id: SESSION_ID } : undefined,
    [`/api/sessions/groups/${GROUP_ID}/results`]: RESULTS,
    "/api/admin/dashboard": DASHBOARD,
    "/api/admin/players": PLAYER_COUNT,
    "/api/admin/usage-statistics": USAGE_DAYS,
    "/api/admin/audit": AUDIT_LOG_PAGE,
    "/api/admin/queues": QUEUE_OVERVIEW,
    "/api/admin/queues/musicbrainz/jobs": JOB_PAGE,
    "/api/admin/queues/MUSICBRAINZ/jobs": JOB_PAGE,
    "/api/admin/batches": BATCH_PAGE,
    "/api/admin/songs": CATALOG_PAGE,
    "/api/admin/songs/recheck-candidates/months": [{ month: "2026-09", songCount: 120, lockedCount: 4 }],
    "/api/admin/songs/recheck-candidates": RECHECK_PAGE,
    "/api/admin/song-reports/queue": REVIEW_QUEUE,
  };
}

async function fulfillApi(route: Route, frontendOrigin: string, status: number, body: unknown) {
  await route.fulfill({
    status,
    contentType: "application/json",
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: {
      "access-control-allow-origin": frontendOrigin,
      "access-control-allow-credentials": "true",
    },
  });
}

/**
 * Answers every request that leaves the frontend origin, so no backend or external host is reached.
 * Returns the list of API paths that had no fixture.
 */
export async function mockApi(page: Page, sessionState: SessionState, frontendOrigin: string, apiOrigin: string, options: { timelineCardCount?: number; playMode?: string; responses?: Record<string, unknown> } = {}) {
  const unmockedPaths: string[] = [];
  const responses = { ...apiResponses(sessionState, options.timelineCardCount, options.playMode), ...options.responses };

  await page.routeWebSocket("**/ws", (socket) => {
    socket.onMessage((message) => {
      const [command] = message.toString().split("\n");
      if (command === "CONNECT" || command === "STOMP") {
        socket.send("CONNECTED\nversion:1.2\nheart-beat:0,0\n\n\0");
      }
    });
  });

  await page.route((url) => url.origin !== frontendOrigin, async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== apiOrigin) {
      await route.abort();
      return;
    }
    if (sessionState === "signedOut") {
      await fulfillApi(route, frontendOrigin, HTTP_UNAUTHORIZED, {});
      return;
    }
    if (!(url.pathname in responses)) {
      unmockedPaths.push(url.pathname);
      await fulfillApi(route, frontendOrigin, HTTP_NOT_FOUND, {});
      return;
    }
    const body = responses[url.pathname];
    await fulfillApi(route, frontendOrigin, body === undefined ? HTTP_NO_CONTENT : HTTP_OK, body);
  });

  return unmockedPaths;
}
