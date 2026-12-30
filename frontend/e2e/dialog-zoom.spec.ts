import { expect, test, type Page } from "@playwright/test";

import { waitForStableLayout } from "./support/layout-checks";
import { GROUP_ID, mockApi, PLAYLIST_ID, SESSION_ID, type SessionState } from "./support/route-api-mock";

const API_ORIGIN = "http://localhost:8080";
// A phone of 390x844 and a computer of 1440x900 at 200% page zoom.
const ZOOMED_VIEWPORTS = [
  { name: "phone", width: 195, height: 422 },
  { name: "computer", width: 720, height: 450 },
];

interface PopUpCase {
  name: string;
  path: string;
  sessionState: SessionState;
  open: (page: Page) => Promise<void>;
}

function press(...buttonNames: (string | RegExp)[]) {
  return async (page: Page) => {
    for (const name of buttonNames) {
      await page.getByRole("button", { name }).or(page.getByRole("menuitem", { name })).first().click();
    }
  };
}

const PLAYLIST_PATH = `/playlists/${PLAYLIST_ID}`;
const LOBBY_PATH = `/groups/${GROUP_ID}`;

const POP_UPS: PopUpCase[] = [
  { name: "How to play", path: "/", sessionState: "signedOut", open: press("How to play", "All rules") },
  { name: "account menu", path: "/settings", sessionState: "idle", open: press(/^Account$/) },
  { name: "new playlist", path: "/playlists", sessionState: "idle", open: press("New playlist") },
  { name: "join a playlist", path: "/playlists", sessionState: "idle", open: press("Join a playlist") },
  { name: "export cards", path: PLAYLIST_PATH, sessionState: "idle", open: press(/^Export/) },
  { name: "members", path: PLAYLIST_PATH, sessionState: "idle", open: press(/member/i) },
  { name: "remove song", path: PLAYLIST_PATH, sessionState: "idle", open: press("Remove from playlist") },
  { name: "delete playlist", path: `${PLAYLIST_PATH}/edit`, sessionState: "idle", open: press("Delete") },
  { name: "member permissions", path: PLAYLIST_PATH, sessionState: "idle", open: press(/member/i, /^Permissions for/) },
  { name: "turn off two-step sign-in", path: "/settings", sessionState: "idle", open: press(/^Turn off/) },
  { name: "delete account", path: "/settings", sessionState: "idle", open: press("Delete account") },
  { name: "profile picture", path: "/settings", sessionState: "idle", open: press(/picture/i) },
  { name: "lobby settings", path: LOBBY_PATH, sessionState: "inLobby", open: press("Settings") },
  { name: "lobby songs", path: LOBBY_PATH, sessionState: "inLobby", open: press(/playlist|songs/i) },
  { name: "leave lobby", path: LOBBY_PATH, sessionState: "inLobby", open: press("Leave lobby") },
  { name: "report a player", path: LOBBY_PATH, sessionState: "inLobby", open: press(/^Sam.*options$/, "Report") },
  { name: "leave game", path: `/sessions/${SESSION_ID}`, sessionState: "inGame", open: press("Leave game") },
];

/** Controls of the open pop-up that a player cannot bring onto the screen, or that something covers. */
async function findUnreachableControls(page: Page) {
  return page.evaluate(() => {
    const tolerancePixels = 1;
    const popUps = [...document.querySelectorAll<HTMLElement>("[role='dialog'], [role='alertdialog'], [role='menu']")];
    const popUp = popUps.at(-1);
    if (!popUp) return ["no pop-up is open"];
    const problems: string[] = [];
    if (popUp.scrollWidth > popUp.clientWidth + tolerancePixels) problems.push(`the pop-up is ${popUp.scrollWidth - popUp.clientWidth} pixels too wide`);
    popUp.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea").forEach((control) => {
      if (!control.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return;
      control.scrollIntoView({ block: "center", inline: "nearest" });
      const bounds = control.getBoundingClientRect();
      if (bounds.width < tolerancePixels * 2 || bounds.height < tolerancePixels * 2) return;
      const label = control.getAttribute("aria-label") ?? control.textContent?.trim() ?? control.tagName;
      const isOutside = bounds.left < -tolerancePixels || bounds.right > window.innerWidth + tolerancePixels || bounds.top < -tolerancePixels || bounds.bottom > window.innerHeight + tolerancePixels;
      if (isOutside) { problems.push(`${label} is off the screen`); return; }
      const topElement = document.elementFromPoint(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
      if (topElement && !control.contains(topElement) && !topElement.contains(control) && !control.closest("label")?.contains(topElement)) problems.push(`${label} is covered`);
    });
    return problems;
  });
}

for (const viewport of ZOOMED_VIEWPORTS) {
  test.describe(`pop-ups on a ${viewport.name} at 200% zoom`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height }, contextOptions: { reducedMotion: "reduce" } });

    for (const popUp of POP_UPS) {
      test(`every control of the pop-up "${popUp.name}" can be reached`, async ({ page, context, baseURL }, testInfo) => {
        const frontendOrigin = new URL(baseURL ?? "").origin;
        if (popUp.sessionState !== "signedOut") {
          await context.addCookies([{ name: "session_hint", value: "zoom-fixture", url: frontendOrigin }]);
        }
        await mockApi(page, popUp.sessionState, frontendOrigin, API_ORIGIN);
        await page.goto(popUp.path);
        // The badge of the development server lies over the page and is not part of the app.
        await page.addStyleTag({ content: "nextjs-portal { display: none; }" });
        await popUp.open(page);
        await expect(page.getByRole("dialog").or(page.getByRole("alertdialog")).last()).toBeVisible();
        await waitForStableLayout(page);
        await page.screenshot({ path: testInfo.outputPath("pop-up.png") });
        expect(await findUnreachableControls(page)).toEqual([]);
      });
    }
  });
}
