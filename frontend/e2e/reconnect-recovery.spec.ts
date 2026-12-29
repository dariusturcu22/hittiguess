import { expect, test } from "@playwright/test";

import { FIRST_USER_ID, GROUP_ID, ReconnectFixtureBroker, RECONNECT_TIMEOUT_MILLISECONDS, SECOND_PLAYER_ID, SESSION_ID, SESSION_TOPIC, SOCKET_CLOSE_CODE } from "./support/reconnect-fixture-broker";

test.describe("Reconnect recovery", () => {
  test("recovers updated round phase across socket drop and reconnect", async ({ page }) => {
    const broker = new ReconnectFixtureBroker();
    await broker.setupRoutes(page, FIRST_USER_ID);

    await page.goto(`/sessions/${SESSION_ID}`);
    await page.addStyleTag({ content: "nextjs-portal { display: none; }" });

    await expect(page.getByText("Your turn", { exact: true })).toBeVisible();

    const activeConnection = [...broker.connections].find((connection) => connection.subscriptions.has(SESSION_TOPIC));
    if (!activeConnection) {
      throw new Error("Missing active session subscription");
    }

    // Drop the socket while the player is offline
    await activeConnection.socket.close({ code: SOCKET_CLOSE_CODE });

    // While offline, the round advances to betting phase
    broker.round = {
      ...broker.round,
      status: "BETTING",
      activePlayerId: SECOND_PLAYER_ID,
    };

    // Wait for the client to reconnect
    await expect.poll(
      () => [...broker.connections].some((connection) => connection !== activeConnection && connection.subscriptions.has(SESSION_TOPIC)),
      { timeout: RECONNECT_TIMEOUT_MILLISECONDS },
    ).toBe(true);

    // On reconnect, the session query was refetched and reflects the BETTING phase
    await expect(page.getByRole("timer", { name: /Betting closes in/ })).toBeVisible();
  });

  test("sends player to results when game completed while offline", async ({ page }) => {
    const broker = new ReconnectFixtureBroker();
    await broker.setupRoutes(page, FIRST_USER_ID);

    await page.goto(`/sessions/${SESSION_ID}`);
    await page.addStyleTag({ content: "nextjs-portal { display: none; }" });

    await expect(page.getByText("Your turn", { exact: true })).toBeVisible();

    const activeConnection = [...broker.connections].find((connection) => connection.subscriptions.has(SESSION_TOPIC));
    if (!activeConnection) {
      throw new Error("Missing active session subscription");
    }

    // Drop the socket
    await activeConnection.socket.close({ code: SOCKET_CLOSE_CODE });

    // While offline, game completed on backend and session was purged
    broker.gameCompleted = true;
    broker.activeGame = false;

    // Wait for reconnect
    await expect.poll(
      () => [...broker.connections].some((connection) => connection !== activeConnection),
      { timeout: RECONNECT_TIMEOUT_MILLISECONDS },
    ).toBe(true);

    // Reconnect refetches session (which is 404) and navigates to the results page
    await expect(page).toHaveURL(new RegExp(`/sessions/${SESSION_ID}/results`));
    await expect(page.getByRole("heading", { name: "Game over" })).toBeVisible();
    await expect(page.getByText(/^Alex wins with/)).toHaveCount(1);
  });

  test("shows removed state when group removal occurred while offline", async ({ page }) => {
    const broker = new ReconnectFixtureBroker();
    broker.activeGame = false;
    await broker.setupRoutes(page, FIRST_USER_ID);

    await page.goto(`/groups/${GROUP_ID}`);
    await page.addStyleTag({ content: "nextjs-portal { display: none; }" });

    await expect(page.getByRole("heading", { name: "Group Lobby" })).toBeVisible();

    const findGroupConnection = () => [...broker.connections].find((connection) => connection.subscriptions.has(`/topic/groups/${GROUP_ID}/membership`));
    await expect.poll(() => findGroupConnection() !== undefined).toBe(true);
    const activeConnection = findGroupConnection();
    if (!activeConnection) {
      throw new Error("Missing group membership subscription");
    }

    // Drop the socket
    await activeConnection.socket.close({ code: SOCKET_CLOSE_CODE });

    // While offline, admin removed the player
    broker.isMemberRemoved = true;

    // Wait for reconnect
    await expect.poll(
      () => [...broker.connections].some((connection) => connection !== activeConnection),
      { timeout: RECONNECT_TIMEOUT_MILLISECONDS },
    ).toBe(true);

    // Reconnect refetches group, receives 403 / removed status, and shows unavailable screen
    await expect(page.getByRole("heading", { name: "Group unavailable" })).toBeVisible();
    await expect(page.getByText("This group may have ended, or this account no longer has access to it.")).toBeVisible();
  });
});
