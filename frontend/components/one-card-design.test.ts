// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const SOURCE_DIRECTORIES = ["app", "components"];
const OWN_CARD_FILE = join("components", "gameplay", "song-card.tsx");
const LINT_TIMEOUT_MILLISECONDS = 30_000;

// Class names of card parts and card states. The shared components need none of them.
const HAND_DRAWN_CARD_PATTERN = /(?<![\w-])(?!data-)[\w-]*card(?:-|\s+\.)(?:artist|year|hidden|revealed|unknown|preview)(?![\w-])/;
// A square frame with the corner radius and border of the card, written out again.
const COPIED_FRAME_PATTERN = /rounded-\[22px\][^"`]*border-\[5px\]|border-\[5px\][^"`]*rounded-\[22px\]/;

function filesWith(...extensions: string[]): string[] {
  return SOURCE_DIRECTORIES.flatMap((directory) => readdirSync(directory, { recursive: true, encoding: "utf8" }).map((file) => join(directory, file)))
    .filter((file) => extensions.some((extension) => file.endsWith(extension)) && !file.includes(".test."));
}

describe("one card design", () => {
  it("has no card drawn by hand in a stylesheet or a page", () => {
    const offenders = filesWith(".css", ".tsx").filter((file) => HAND_DRAWN_CARD_PATTERN.test(readFileSync(file, "utf8")));
    expect(offenders).toEqual([]);
  });

  it("writes the card frame only in the shared component", () => {
    const offenders = filesWith(".tsx").filter((file) => file !== OWN_CARD_FILE && COPIED_FRAME_PATTERN.test(readFileSync(file, "utf8")));
    expect(offenders).toEqual([]);
  });

  it.each([".bet-card .year { }", ".pub-card-artist { }", '<div className="auth-card-hidden" />'])("recognizes %s as a copy", (source) => {
    expect(HAND_DRAWN_CARD_PATTERN.test(source)).toBe(true);
  });

  it("reports a year or a question mark that stands alone in an element", async () => {
    const eslint = new ESLint();
    const source = "export function Copy() { return <div><b>1994</b><b>?</b><p>Since 1994</p><h2>Remove {\"Ana\"}?</h2></div>; }";
    const [result] = await eslint.lintText(source, { filePath: "components/copy.tsx" });
    expect(result.messages.filter((message) => message.ruleId === "no-restricted-syntax")).toHaveLength(2);
  }, LINT_TIMEOUT_MILLISECONDS);
});
