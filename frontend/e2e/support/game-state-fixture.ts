import type { Page, WebSocketRoute } from "@playwright/test";

import { gameSession, mockApi, OTHER_PLAYER_ID, OTHER_USER_ID, PLAYER_ID, PLAYER_NAME, SESSION_ID, USER_ID } from "./route-api-mock";

export type GameState = "intro" | "turn" | "placed" | "watch" | "roomDj" | "remoteDj" | "locked" | "bet" | "betPlaced" | "reveal" | "revealWrong";

export const GAME_STATES: GameState[] = ["intro", "turn", "placed", "watch", "roomDj", "remoteDj", "locked", "bet", "betPlaced", "reveal", "revealWrong"];

export const THIRD_PLAYER_ID = 8;
const THIRD_USER_ID = 13;
const FOURTH_PLAYER_ID = 10;
const FOURTH_USER_ID = 14;
export const LONG_PLAYER_NAME = "Alexandra-Maria";
const ROUND_ID = 30;
const TURN_LENGTH_MILLISECONDS = 180_000;
const TURN_ELAPSED_MILLISECONDS = 20_000;
const LOCK_IN_LEFT_MILLISECONDS = 4_500;
const BETTING_LEFT_MILLISECONDS = 28_000;
const FIRST_TURN_NUMBER = 1;
const LATER_TURN_NUMBER = 3;
const PLACED_POSITION = 2;
const FIRST_BETTOR_POSITION = 1;
const SESSION_TOPIC = `/topic/sessions/${SESSION_ID}/round`;

const SONG_POOL = [
  { artist: "Blondie", title: "Heart of Glass", releaseYear: 1978, color: "a6e3a1" },
  { artist: "Toto", title: "Africa", releaseYear: 1982, color: "89b4fa" },
  { artist: "Nirvana", title: "Smells Like Teen Spirit", releaseYear: 1991, color: "f9e2af" },
  { artist: "Natalie Imbruglia", title: "Torn", releaseYear: 1998, color: "cba6f7" },
  { artist: "The Killers", title: "Mr. Brightside", releaseYear: 2004, color: "f5c2e7" },
];

export function timelineOf(cardCount: number, firstSongId: number) {
  return Array.from({ length: cardCount }, (_, cardIndex) => {
    const song = SONG_POOL[cardIndex % SONG_POOL.length];
    return { ...song, songId: firstSongId + cardIndex, position: cardIndex };
  }).sort((first, second) => first.releaseYear - second.releaseYear).map((card, position) => ({ ...card, position }));
}

function playModeOf(state: GameState): string {
  return state === "remoteDj" ? "REMOTE" : "ROOM";
}

function sessionForState(state: GameState, timelineCardCount: number) {
  const now = Date.now();
  const isViewerActive = ["intro", "turn", "placed"].includes(state);
  const isViewerDj = state === "roomDj" || state === "remoteDj";
  const isPlacing = isViewerActive || isViewerDj || state === "watch";
  const activePlayerId = isViewerActive ? PLAYER_ID : THIRD_PLAYER_ID;
  const elapsed = state === "intro" ? 0 : TURN_ELAPSED_MILLISECONDS;
  let status = "AWAITING_PLACEMENT";
  if (state === "locked") status = "COUNTDOWN";
  else if (state === "bet" || state === "betPlaced") status = "BETTING";
  else if (state === "reveal" || state === "revealWrong") status = "REVEALED";
  const hasBets = state === "betPlaced" || state === "revealWrong";
  return {
    ...gameSession(timelineCardCount),
    winConditionCardCount: 10,
    playMode: playModeOf(state),
    skipsRemaining: 3,
    currentRound: {
      id: ROUND_ID,
      turnNumber: state === "intro" ? FIRST_TURN_NUMBER : LATER_TURN_NUMBER,
      roundNumber: state === "intro" ? 1 : 4,
      activePlayerId,
      djPlayerId: isViewerDj ? PLAYER_ID : OTHER_PLAYER_ID,
      status,
      serverTime: new Date(now).toISOString(),
      placementEndsAt: new Date(now + TURN_LENGTH_MILLISECONDS - elapsed).toISOString(),
      countdownEndsAt: new Date(now + LOCK_IN_LEFT_MILLISECONDS).toISOString(),
      bettingWindowEndsAt: new Date(now + BETTING_LEFT_MILLISECONDS).toISOString(),
      ...(isPlacing ? {} : { placedPosition: PLACED_POSITION }),
      bets: hasBets ? [{ id: 1, playerId: PLAYER_ID, position: FIRST_BETTOR_POSITION }] : [],
      ...(status === "REVEALED" ? { placementCorrect: state === "reveal", revealedArtist: "Eurythmics", revealedTitle: "Sweet Dreams (Are Made of This)", revealedYear: 1983, revealedColor: "fab387" } : {}),
    },
    players: [
      { id: PLAYER_ID, userId: USER_ID, displayName: PLAYER_NAME, status: "ACTIVE", turnOrder: 0, timeline: timelineOf(isViewerActive ? timelineCardCount : 6, 100), tokenCount: 2 },
      { id: THIRD_PLAYER_ID, userId: THIRD_USER_ID, displayName: LONG_PLAYER_NAME, status: "ACTIVE", turnOrder: 1, timeline: timelineOf(timelineCardCount, 200), tokenCount: 2 },
      { id: OTHER_PLAYER_ID, userId: OTHER_USER_ID, displayName: "Sam", status: "ACTIVE", turnOrder: 2, timeline: timelineOf(3, 300), tokenCount: 1 },
      { id: FOURTH_PLAYER_ID, userId: FOURTH_USER_ID, displayName: "Theo", status: "ACTIVE", turnOrder: 3, timeline: timelineOf(2, 400), tokenCount: 0 },
    ],
  };
}

export interface GameFixture {
  sendRoundEvent: (type: string, payload: Record<string, unknown>) => void;
  sendCorrectGuesses: () => void;
  sentFrames: string[];
}

// Opens the game page in one state with a local socket that accepts events from the test.
export async function openGameState(page: Page, state: GameState, { frontendOrigin, apiOrigin, timelineCardCount = 4 }: { frontendOrigin: string; apiOrigin: string; timelineCardCount?: number }): Promise<GameFixture> {
  await page.context().addCookies([{ name: "session_hint", value: "game-state-fixture", url: frontendOrigin }]);
  await page.addInitScript(() => localStorage.setItem("theme", "dark"));
  await mockApi(page, "inGame", frontendOrigin, apiOrigin, {
    playMode: playModeOf(state),
    responses: {
      [`/api/sessions/${SESSION_ID}`]: sessionForState(state, timelineCardCount),
      [`/api/sessions/${SESSION_ID}/link-out`]: { roundId: ROUND_ID, watchUrl: "https://www.youtube.com/watch?v=fixture0000" },
    },
  });
  const subscriptions = new Map<string, { socket: WebSocketRoute; id: string }>();
  const sentFrames: string[] = [];
  await page.routeWebSocket("**/ws", (socket) => {
    socket.onMessage((message) => {
      const frame = message.toString();
      const [command, ...headerLines] = frame.split("\n");
      if (command === "CONNECT" || command === "STOMP") socket.send("CONNECTED\nversion:1.2\nheart-beat:0,0\n\n\0");
      else if (command === "SUBSCRIBE") {
        const headerValue = (name: string) => headerLines.find((line) => line.startsWith(`${name}:`))?.slice(name.length + 1) ?? "";
        subscriptions.set(headerValue("destination"), { socket, id: headerValue("id") });
      } else if (command === "SEND") sentFrames.push(frame);
    });
  });
  function sendRoundEvent(type: string, payload: Record<string, unknown>) {
    const subscription = subscriptions.get(SESSION_TOPIC);
    subscription?.socket.send(`MESSAGE\ndestination:${SESSION_TOPIC}\nsubscription:${subscription.id}\nmessage-id:fixture\n\n${JSON.stringify({ type, sessionId: SESSION_ID, payload })}\0`);
  }
  await page.goto(`/sessions/${SESSION_ID}`);
  await page.addStyleTag({ content: "nextjs-portal { display: none; }" });
  return {
    sentFrames,
    sendRoundEvent,
    sendCorrectGuesses() {
      sendRoundEvent("GUESS_CORRECT", { playerId: FOURTH_PLAYER_ID, displayName: "Theo", artistGuessed: true });
      sendRoundEvent("GUESS_CORRECT", { playerId: OTHER_PLAYER_ID, displayName: "Sam", titleGuessed: true });
      sendRoundEvent("GUESS_CORRECT", { playerId: THIRD_PLAYER_ID, displayName: LONG_PLAYER_NAME, artistGuessed: true });
    },
  };
}
