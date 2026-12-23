import { randomBytes } from "node:crypto";

import { describe, expect, it } from "vitest";

import { DEFAULT_BUDGET_KILOBYTES, findBudgetViolations, findMissingBudgetedRoutes, ROUTE_BUDGET_KILOBYTES } from "./check-bundle-budget.mjs";

const BYTES_PER_KILOBYTE = 1024;

// Random bytes do not compress, so the gzipped size matches the requested size.
function violationsFor(route, kilobytes, extraText = "") {
  const chunk = Buffer.concat([randomBytes(kilobytes * BYTES_PER_KILOBYTE), Buffer.from(extraText)]);
  return findBudgetViolations([{ route, firstLoadChunkPaths: ["chunk.js"] }], () => chunk);
}

describe("bundle budget", () => {
  it("passes a route within its budget", () => {
    expect(violationsFor("/about", DEFAULT_BUDGET_KILOBYTES - 1)).toEqual([]);
  });

  it("fails a route over the default budget", () => {
    expect(violationsFor("/about", DEFAULT_BUDGET_KILOBYTES + 1)).toEqual([expect.stringContaining("/about loads")]);
  });

  it("holds a route with its own budget to that budget", () => {
    expect(violationsFor("/", ROUTE_BUDGET_KILOBYTES["/"] + 1)).toHaveLength(1);
  });

  it("fails a route that loads on-demand code up front", () => {
    expect(violationsFor("/about", 1, "@sapphi-red/web-noise-suppressor/rnnoise")).toEqual(["/about loads the noise filter up front."]);
  });

  it("fails a build that reports no routes", () => {
    expect(findBudgetViolations([], () => Buffer.alloc(0))).toHaveLength(1);
  });

  it("reports budgeted routes missing from the build stats", () => {
    const present = Object.keys(ROUTE_BUDGET_KILOBYTES)
      .filter((route) => route !== "/login")
      .map((route) => ({ route }));

    expect(findMissingBudgetedRoutes(present)).toEqual(["The budgeted route /login is missing from the build stats."]);
  });
});
