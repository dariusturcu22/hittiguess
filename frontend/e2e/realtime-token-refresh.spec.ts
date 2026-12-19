import { expect, test } from "@playwright/test";

import { FIRST_USER_ID, ReconnectFixtureBroker, RECONNECT_TIMEOUT_MILLISECONDS, SECOND_PLAYER_ID, SESSION_ID, SESSION_TOPIC, SOCKET_CLOSE_CODE } from "./support/reconnect-fixture-broker";

const REFRESH_DELAY_MILLISECONDS = 2_500;
const RECONNECT_BANNER_TEXT = "Connection lost. Reconnecting.";

test.describe("Realtime token refresh", () => {
  test("refreshes the login once, reconnects every socket and plays on after the access token expires", async ({ page }) => {
    const broker = new ReconnectFixtureBroker();
    broker.refreshDelayMilliseconds = REFRESH_DELAY_MILLISECONDS;
    await broker.setupRoutes(page, FIRST_USER_ID);
    await page.goto(`/sessions/${SESSION_ID}`);
    await page.addStyleTag({ content: "nextjs-portal { display: none; }" });
    await expect(page.getByText("Your turn", { exact: true })).toBeVisible();
    await expect.poll(() => [...broker.connections].some((connection) => connection.subscriptions.has(SESSION_TOPIC))).toBe(true);
    const droppedConnections = [...broker.connections];
    expect(broker.refreshRequestCount).toBe(0);

    broker.isAccessTokenValid = false;
    broker.round = { ...broker.round, status: "BETTING", activePlayerId: SECOND_PLAYER_ID };
    await Promise.all(droppedConnections.map((connection) => connection.socket.close({ code: SOCKET_CLOSE_CODE })));

    await expect(page.getByText(RECONNECT_BANNER_TEXT)).toBeVisible();
    await expect.poll(
      () => [...broker.connections].some((connection) => !droppedConnections.includes(connection) && connection.subscriptions.has(SESSION_TOPIC)),
      { timeout: RECONNECT_TIMEOUT_MILLISECONDS },
    ).toBe(true);

    await expect(page.getByRole("timer", { name: /Betting closes in/ })).toBeVisible();
    await expect(page.getByText(RECONNECT_BANNER_TEXT)).toBeHidden();
    expect(broker.refreshRequestCount).toBe(1);
  });
});
