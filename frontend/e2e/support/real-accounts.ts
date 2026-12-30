import type { APIResponse, Locator, Page } from "@playwright/test";

const TOO_MANY_REQUESTS_STATUS = 429;
const FORBIDDEN_STATUS = 403;
const STALE_TOKEN_TEXT = "Invalid CSRF Token";
const RETRY_WAIT_MILLISECONDS = 6_500;
const MAXIMUM_ATTEMPTS = 12;

// The start page shows the code fields, or the lobby the account is still in.
export const SIGNED_IN_HEADING = /^(Enter code|Your lobby)$/;

async function isRefusedForNow(response: APIResponse): Promise<boolean> {
  if (response.status() === TOO_MANY_REQUESTS_STATUS) return true;
  return response.status() === FORBIDDEN_STATUS && (await response.text()).includes(STALE_TOKEN_TEXT);
}

// Song creation allows ten requests a minute for each user, and the open page can renew the CSRF token between
// reading and sending it. `send` must read the token itself, so every attempt uses the current one.
export async function sendUntilAccepted(page: Page, send: () => Promise<APIResponse>): Promise<APIResponse> {
  let response = await send();
  for (let attempt = 1; attempt < MAXIMUM_ATTEMPTS && await isRefusedForNow(response); attempt += 1) {
    if (response.status() === TOO_MANY_REQUESTS_STATUS) await page.waitForTimeout(RETRY_WAIT_MILLISECONDS);
    response = await send();
  }
  return response;
}

/** The pop-up of an account that is still a member of a lobby or game. */
export function rejoinQuestion(page: Page): Locator {
  return page.getByRole("alertdialog", { name: /Rejoin\?$/ });
}
