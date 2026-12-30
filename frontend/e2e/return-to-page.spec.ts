import { expect, test, type Page } from "@playwright/test";

import { FIRST_USER_ID, ReconnectFixtureBroker, SESSION_ID, SESSION_TOPIC, SOCKET_CLOSE_CODE } from "./support/reconnect-fixture-broker";

const AWAY_MILLISECONDS = 8_000;
const RETURN_LIMIT_MILLISECONDS = 1_000;
const DEAD_SOCKET_LIMIT_MILLISECONDS = 3_500;
const HEALTHY_OBSERVATION_MILLISECONDS = 3_000;
const POLL_MILLISECONDS = 20;
const CHAT_TOPIC = /^\/topic\/groups\/\d+\/chat$/;

async function openGame(page: Page): Promise<ReconnectFixtureBroker> {
  const broker = new ReconnectFixtureBroker();
  await broker.setupRoutes(page, FIRST_USER_ID);
  await page.goto(`/sessions/${SESSION_ID}`);
  await expect.poll(() => sessionConnections(broker).length).toBe(1);
  return broker;
}

function sessionConnections(broker: ReconnectFixtureBroker) {
  return [...broker.connections].filter((connection) => connection.subscriptions.has(SESSION_TOPIC));
}

function hasChatConnection(broker: ReconnectFixtureBroker) {
  return [...broker.connections].some((connection) => [...connection.subscriptions.keys()].some((topic) => CHAT_TOPIC.test(topic)));
}

async function returnToPage(page: Page) {
  await page.evaluate(() => {
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("online"));
  });
}

test.describe("Return to the page", () => {
  test("connects at once when the sockets died while the player was away", async ({ page }, testInfo) => {
    const broker = await openGame(page);
    broker.isRefusingSockets = true;
    await Promise.all([...broker.connections].map((connection) => connection.socket.close({ code: SOCKET_CLOSE_CODE })));
    broker.connections.clear();
    await page.waitForTimeout(AWAY_MILLISECONDS);
    broker.isRefusingSockets = false;

    const returnedAt = Date.now();
    await returnToPage(page);
    await expect.poll(() => sessionConnections(broker).length, { intervals: [POLL_MILLISECONDS] }).toBe(1);

    const reconnectMilliseconds = Date.now() - returnedAt;
    testInfo.annotations.push({ type: "reconnect", description: `${reconnectMilliseconds} ms` });
    expect(reconnectMilliseconds).toBeLessThan(RETURN_LIMIT_MILLISECONDS);
  });

  test("replaces a socket that looks open but is dead", async ({ page }, testInfo) => {
    const broker = await openGame(page);
    const [deadConnection] = sessionConnections(broker);
    broker.isAnsweringChecks = false;

    const returnedAt = Date.now();
    await returnToPage(page);
    await expect.poll(
      () => sessionConnections(broker).some((connection) => connection !== deadConnection),
      { intervals: [POLL_MILLISECONDS] },
    ).toBe(true);

    const reconnectMilliseconds = Date.now() - returnedAt;
    testInfo.annotations.push({ type: "reconnect", description: `${reconnectMilliseconds} ms` });
    expect(reconnectMilliseconds).toBeLessThan(DEAD_SOCKET_LIMIT_MILLISECONDS);
  });

  test("keeps healthy sockets", async ({ page }) => {
    const broker = await openGame(page);
    await expect.poll(() => hasChatConnection(broker)).toBe(true);
    const connectionsBefore = [...broker.connections];
    await returnToPage(page);
    await page.waitForTimeout(HEALTHY_OBSERVATION_MILLISECONDS);
    expect([...broker.connections]).toEqual(connectionsBefore);
    await expect(page.getByText(/Reconnecting/)).toHaveCount(0);
  });
});
