import type { Page, WebSocketRoute } from "@playwright/test";

// The page under test runs here, and the mocked API must allow this origin.
const FRONTEND_ORIGIN = new URL(process.env.PLAYWRIGHT_BASE_URL || "http://localhost:3000").origin;
export const GROUP_ID = 4;
export const SESSION_ID = 9;
export const FIRST_USER_ID = 11;
export const SECOND_USER_ID = 12;
export const FIRST_PLAYER_ID = 6;
export const SECOND_PLAYER_ID = 7;
export const ROUND_ID = 30;
export const DESKTOP = { width: 1440, height: 900 };
export const RECONNECT_TIMEOUT_MILLISECONDS = 10_000;
export const AVATAR = "data:image/svg+xml;base64," + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="#89b4fa"/><rect x="8" y="8" width="16" height="16" fill="#313244"/></svg>').toString("base64");
export const MEMBERS = [
  { id: 1, userId: FIRST_USER_ID, displayName: "Alex", avatarUrl: AVATAR, isAdmin: true, isConnected: true },
  { id: 2, userId: SECOND_USER_ID, displayName: "Sam", isAdmin: false, isConnected: true },
];
export const STARTING_TIMELINE = [
  { songId: 31, artist: "Sample artist", title: "First track", releaseYear: 1998, color: "89b4fa", position: 0 },
  { songId: 32, artist: "Another artist", title: "Second track", releaseYear: 2003, color: "a6e3a1", position: 1 },
];
export const SESSION_TOPIC = `/topic/sessions/${SESSION_ID}/round`;
export const HTTP_OK_STATUS = 200;
export const HTTP_NO_CONTENT_STATUS = 204;
export const HTTP_FORBIDDEN_STATUS = 403;
export const HTTP_NOT_FOUND_STATUS = 404;
const CONNECTION_CHECK_DESTINATION = "/app/connection-check";
export const STOMP_COMMAND = { connect: "CONNECT", stomp: "STOMP", subscribe: "SUBSCRIBE", send: "SEND" };
export const TERMINATOR = "\0";
export const HEADER_SEPARATOR = ":";
export const BODY_SEPARATOR = "\n\n";
export const SOCKET_CLOSE_CODE = 1011;

export type Connection = { userId: number; socket: WebSocketRoute; subscriptions: Map<string, string> };

export class ReconnectFixtureBroker {
  readonly connections = new Set<Connection>();
  activeGame = true;
  isAccessTokenValid = true;
  isRefusingSockets = false;
  isAnsweringChecks = true;
  refreshRequestCount = 0;
  refreshDelayMilliseconds = 0;
  gameCompleted = false;
  isMemberRemoved = false;
  round = {
    id: ROUND_ID,
    turnNumber: 3,
    roundNumber: 2,
    activePlayerId: FIRST_PLAYER_ID,
    djPlayerId: SECOND_PLAYER_ID,
    status: "AWAITING_PLACEMENT",
    countdownEndsAt: undefined as string | undefined,
  };
  guessState = {
    roundId: ROUND_ID,
    artistCount: 2,
    correctArtistCount: 0,
    artistGuessingClosed: false,
    titleGuessed: false,
    titleCorrect: false,
    tokenEarned: false,
  };

  send(destination: string, payload: unknown) {
    for (const connection of this.connections) {
      const subscription = connection.subscriptions.get(destination);
      if (subscription) {
        connection.socket.send(`MESSAGE\ndestination:${destination}\nsubscription:${subscription}\nmessage-id:fixture\n\n${JSON.stringify(payload)}${TERMINATOR}`);
      }
    }
  }

  async setupRoutes(page: Page, userId: number) {
    await page.setViewportSize(DESKTOP);
    await page.context().addCookies([{ name: "session_hint", value: "reconnect-fixture", url: FRONTEND_ORIGIN }]);

    await page.routeWebSocket("**/ws", (socket) => {
      if (this.isRefusingSockets) {
        void socket.close({ code: SOCKET_CLOSE_CODE });
        return;
      }
      const connection: Connection = { userId, socket, subscriptions: new Map() };
      this.connections.add(connection);
      socket.onClose(() => this.connections.delete(connection));
      socket.onMessage((message) => {
        const [headersBlock] = message.toString().split(BODY_SEPARATOR);
        const [command, ...headerLines] = headersBlock.split("\n");
        const headers = new Map(headerLines.map((header) => {
          const separatorIndex = header.indexOf(HEADER_SEPARATOR);
          return [header.slice(0, separatorIndex), header.slice(separatorIndex + HEADER_SEPARATOR.length)];
        }));
        if (command === STOMP_COMMAND.connect || command === STOMP_COMMAND.stomp) {
          if (!this.isAccessTokenValid) {
            socket.send(`ERROR\nmessage:Invalid or expired authentication token\n\n${TERMINATOR}`);
            socket.close({ code: SOCKET_CLOSE_CODE });
            return;
          }
          socket.send(`CONNECTED\nversion:1.2\nheart-beat:0,0\n\n${TERMINATOR}`);
        }
        if (command === STOMP_COMMAND.subscribe) {
          connection.subscriptions.set(headers.get("destination") ?? "", headers.get("id") ?? "");
          if (this.isAnsweringChecks && headers.get("destination") === CONNECTION_CHECK_DESTINATION) this.send(CONNECTION_CHECK_DESTINATION, "alive");
        }
      });
    });

    await page.route("**/auth/refresh", async (route) => {
      const corsHeaders = {
        "access-control-allow-origin": FRONTEND_ORIGIN,
        "access-control-allow-credentials": "true",
        "access-control-allow-methods": "POST",
        "access-control-allow-headers": route.request().headers()["access-control-request-headers"] ?? "content-type",
      };
      if (route.request().method() === "OPTIONS") {
        await route.fulfill({ status: HTTP_NO_CONTENT_STATUS, headers: corsHeaders });
        return;
      }
      this.refreshRequestCount += 1;
      await new Promise((resolve) => setTimeout(resolve, this.refreshDelayMilliseconds));
      this.isAccessTokenValid = true;
      await route.fulfill({ status: HTTP_OK_STATUS, contentType: "application/json", body: "{}", headers: corsHeaders });
    });

    await page.route("**/api/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      let status = HTTP_OK_STATUS;
      let body: unknown = {};

      if (path === "/api/users/me") {
        body = { id: userId, username: "Alex", role: "USER" };
      } else if (path === "/api/groups/active") {
        if (this.isMemberRemoved) {
          status = HTTP_NO_CONTENT_STATUS;
          body = undefined;
        } else {
          body = { id: GROUP_ID, status: this.activeGame ? "LOCKED" : "OPEN", joinCode: "ABCD", playlists: [], members: MEMBERS };
        }
      } else if (path === `/api/groups/${GROUP_ID}`) {
        if (this.isMemberRemoved) {
          status = HTTP_FORBIDDEN_STATUS;
          body = { message: "Access denied" };
        } else {
          body = { id: GROUP_ID, status: this.activeGame ? "LOCKED" : "OPEN", joinCode: "ABCD", playlists: [], members: MEMBERS };
        }
      } else if (path === `/api/sessions/groups/${GROUP_ID}/active`) {
        if (this.activeGame && !this.gameCompleted) {
          body = { id: SESSION_ID };
        } else {
          status = HTTP_NO_CONTENT_STATUS;
          body = undefined;
        }
      } else if (path === `/api/sessions/${SESSION_ID}`) {
        if (this.gameCompleted) {
          status = HTTP_NOT_FOUND_STATUS;
          body = { message: "Session not found" };
        } else {
          body = {
            id: SESSION_ID,
            groupId: GROUP_ID,
            winConditionCardCount: 8,
            djMode: "ROTATING",
            currentRoundNumber: this.round.roundNumber,
            currentRound: this.round,
            players: [
              { id: FIRST_PLAYER_ID, userId: FIRST_USER_ID, displayName: "Alex", status: "ACTIVE", turnOrder: 0, timeline: STARTING_TIMELINE, tokenCount: 2 },
              { id: SECOND_PLAYER_ID, userId: SECOND_USER_ID, displayName: "Sam", status: "ACTIVE", turnOrder: 1, timeline: STARTING_TIMELINE, tokenCount: 2 },
            ],
          };
        }
      } else if (path.endsWith("/guess-state")) {
        body = this.guessState;
      } else if (path === `/api/sessions/groups/${GROUP_ID}/results`) {
        body = {
          groupId: GROUP_ID,
          cardCountRanking: [
            { playerId: FIRST_PLAYER_ID, displayName: "Alex", cardCount: 8, rank: 1 },
            { playerId: SECOND_PLAYER_ID, displayName: "Sam", cardCount: 4, rank: 2 },
          ],
          artistLeaderboard: [],
          titleLeaderboard: [],
        };
      } else if (path.includes("playlists") || path.includes("messages")) {
        body = [];
      } else if (path.includes("/import")) {
        status = HTTP_NO_CONTENT_STATUS;
        body = undefined;
      }

      await route.fulfill({
        status,
        contentType: "application/json",
        body: body === undefined ? undefined : JSON.stringify(body),
        headers: {
          "access-control-allow-origin": FRONTEND_ORIGIN,
          "access-control-allow-credentials": "true",
        },
      });
    });
  }
}
