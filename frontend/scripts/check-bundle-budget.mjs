// Fails the build when the JavaScript that a route loads first grows past its budget,
// or when code that must load on demand is part of it. Run after `next build`.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const ROUTE_STATS_PATH = ".next/diagnostics/route-bundle-stats.json";
const BYTES_PER_KILOBYTE = 1024;

export const DEFAULT_BUDGET_KILOBYTES = 435;
export const ROUTE_BUDGET_KILOBYTES = {
  "/": 325,
  "/login": 370,
  "/register": 355,
  "/groups/[groupId]": 460,
  "/sessions/[sessionId]": 460,
};

// Text that only the on-demand code contains.
export const ON_DEMAND_CODE_MARKERS = {
  "the noise filter": "@sapphi-red/web-noise-suppressor/rnnoise",
  "Sentry replay": "rrweb",
};

/**
 * @param {{ route: string, firstLoadChunkPaths: string[] }[]} routeStats
 * @param {(chunkPath: string) => Buffer} readChunk
 * @returns {string[]} one line for each broken budget
 */
export function findBudgetViolations(routeStats, readChunk) {
  if (routeStats.length === 0) return ["The build reported no routes."];
  return routeStats.flatMap(({ route, firstLoadChunkPaths }) => {
    const chunks = firstLoadChunkPaths.map(readChunk);
    const gzipBytes = chunks.reduce((total, chunk) => total + gzipSync(chunk).length, 0);
    const kilobytes = Math.ceil(gzipBytes / BYTES_PER_KILOBYTE);
    const budget = ROUTE_BUDGET_KILOBYTES[route] ?? DEFAULT_BUDGET_KILOBYTES;
    const violations = Object.entries(ON_DEMAND_CODE_MARKERS)
      .filter(([, marker]) => chunks.some((chunk) => chunk.includes(marker)))
      .map(([name]) => `${route} loads ${name} up front.`);
    if (kilobytes > budget) violations.push(`${route} loads ${kilobytes} KB of gzipped JavaScript, over its ${budget} KB budget.`);
    return violations;
  });
}

export function findMissingBudgetedRoutes(routeStats) {
  const presentRoutes = new Set(routeStats.map(({ route }) => route));
  return Object.keys(ROUTE_BUDGET_KILOBYTES)
    .filter((route) => !presentRoutes.has(route))
    .map((route) => `The budgeted route ${route} is missing from the build stats.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const frontendDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const readBuildFile = (relativePath) => readFileSync(path.join(frontendDirectory, relativePath));
  const routeStats = JSON.parse(readBuildFile(ROUTE_STATS_PATH).toString());
  const violations = [...findMissingBudgetedRoutes(routeStats), ...findBudgetViolations(routeStats, readBuildFile)];
  if (violations.length > 0) {
    console.error(violations.join("\n"));
    process.exit(1);
  }
  console.log(`${routeStats.length} routes are within their JavaScript budgets.`);
}
