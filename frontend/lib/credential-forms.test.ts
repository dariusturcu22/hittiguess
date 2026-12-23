import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";

import nextConfig from "../next.config";

const CREDENTIAL_PAGE_DIRECTORIES = [
  path.resolve(__dirname, "../app/(marketing)/(auth)"),
  path.resolve(__dirname, "../app/(app)/settings"),
];

function formTags(): { file: string; tag: string }[] {
  return CREDENTIAL_PAGE_DIRECTORIES.flatMap((directory) =>
    fs
      .readdirSync(directory, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".tsx") && !file.endsWith(".test.tsx"))
      .flatMap((file) => {
        const source = fs.readFileSync(path.join(directory, file), "utf8");
        return (source.match(/<form\b[\s\S]*?(?<!=)>/g) ?? []).map((tag) => ({ file, tag }));
      }),
  );
}

describe("credential forms", () => {
  // A native submit before hydration must not put the fields into the address.
  it.each(formTags())("submits $file by POST", ({ tag }) => {
    expect(tag).toContain('method="post"');
  });

  it("does not announce the framework in a response header", () => {
    expect(nextConfig.poweredByHeader).toBe(false);
  });
});
