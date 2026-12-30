import { expect, test, type Page } from "@playwright/test";

import { mockApi, PLAYLIST_ID } from "./support/route-api-mock";

const API_ORIGIN = "http://localhost:8080";
const SONGS_PATH = `/api/playlists/${PLAYLIST_ID}/songs`;
const REMOVED_SONG = { id: 101, title: "Leaving track" };
const SONGS = [{ id: 100, title: "First track" }, REMOVED_SONG, { id: 102, title: "Last track" }].map((song) => ({
  ...song, artists: [{ name: "Sample artist", role: "MAIN" }], releaseYear: 1999, youtubeId: `video-${song.id}`, verificationStatus: "VERIFIED", durationSeconds: 210,
}));
// Fewer steps than this mean that the row under the removed one jumped.
const SMALLEST_STEP_COUNT = 3;

function songPage(songs: typeof SONGS) {
  return { items: songs, page: 0, size: 50, totalElements: songs.length, hasMore: false };
}

async function openPlaylist(page: Page, baseURL: string | undefined) {
  const frontendOrigin = new URL(baseURL ?? "").origin;
  await page.context().addCookies([{ name: "session_hint", value: "row-leave-fixture", url: frontendOrigin }]);
  const responses: Record<string, unknown> = { [SONGS_PATH]: songPage(SONGS), [`${SONGS_PATH}/${REMOVED_SONG.id}`]: undefined };
  await mockApi(page, "idle", frontendOrigin, API_ORIGIN, { responses });
  let isRemoved = false;
  await page.route((url) => url.origin === API_ORIGIN && url.pathname.startsWith(SONGS_PATH), async (route) => {
    if (route.request().method() === "DELETE") isRemoved = true;
    if (route.request().method() !== "GET" || !isRemoved) return route.fallback();
    await route.fulfill({
      json: songPage(SONGS.filter((song) => song.id !== REMOVED_SONG.id)),
      headers: { "access-control-allow-origin": frontendOrigin, "access-control-allow-credentials": "true" },
    });
  });
  await page.goto(`/playlists/${PLAYLIST_ID}`);
  await expect(page.locator(".lib-song-row")).toHaveCount(SONGS.length);
}

/** Removes the middle song and returns every position that the last row passed on its way up. */
async function removeAndFollowLastRow(page: Page): Promise<number[]> {
  await page.evaluate(() => {
    const positions: number[] = [];
    (window as unknown as { rowPositions: number[] }).rowPositions = positions;
    const follow = () => {
      const lastRow = [...document.querySelectorAll(".lib-song-row")].at(-1);
      if (lastRow) {
        const top = Math.round(lastRow.getBoundingClientRect().top + window.scrollY);
        if (positions.at(-1) !== top) positions.push(top);
      }
      requestAnimationFrame(follow);
    };
    follow();
  });
  const leavingRow = page.locator(".lib-song-row", { hasText: REMOVED_SONG.title });
  await leavingRow.getByRole("button", { name: "Remove from playlist" }).click();
  await page.getByRole("dialog").or(page.getByRole("alertdialog")).getByRole("button", { name: /^Remove/ }).click();
  await expect(leavingRow).toHaveCount(0);
  await expect(page.locator(".lib-song-row")).toHaveCount(SONGS.length - 1);
  return page.evaluate(() => (window as unknown as { rowPositions: number[] }).rowPositions);
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`the rows under a removed song move up without a jump at ${viewport.width}px`, async ({ page, baseURL }) => {
    await page.setViewportSize(viewport);
    await openPlaylist(page, baseURL);
    const positions = await removeAndFollowLastRow(page);

    expect(positions.length).toBeGreaterThan(SMALLEST_STEP_COUNT);
    expect(positions).toEqual([...positions].sort((first, second) => second - first));
  });
}

test.describe("with reduced motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  test("a removed song goes at once", async ({ page, baseURL }) => {
    await openPlaylist(page, baseURL);
    const [start, end, ...rest] = await removeAndFollowLastRow(page);

    expect(start).toBeGreaterThan(end);
    expect(rest).toEqual([]);
  });
});
