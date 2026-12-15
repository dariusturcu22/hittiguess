import { describe, expect, it } from "vitest";

import { isForbiddenOrNotFoundError, MAX_QUERY_RETRIES, shouldRetryQuery } from "./query-error";

const clientError = (status: number) => ({ isAxiosError: true, response: { status } });
const serverError = (status: number) => ({ isAxiosError: true, response: { status } });

describe("query error helpers", () => {
  it("does not retry any 4xx answer", () => {
    for (const status of [400, 401, 403, 404, 429]) {
      expect(shouldRetryQuery(0, clientError(status))).toBe(false);
    }
  });

  it("retries network and server errors up to the limit", () => {
    expect(shouldRetryQuery(0, new Error("Network Error"))).toBe(true);
    expect(shouldRetryQuery(0, serverError(500))).toBe(true);
    expect(shouldRetryQuery(MAX_QUERY_RETRIES - 1, serverError(503))).toBe(true);
    expect(shouldRetryQuery(MAX_QUERY_RETRIES, serverError(503))).toBe(false);
  });

  it("detects forbidden and not found answers", () => {
    expect(isForbiddenOrNotFoundError(clientError(403))).toBe(true);
    expect(isForbiddenOrNotFoundError(clientError(404))).toBe(true);
    expect(isForbiddenOrNotFoundError(clientError(500))).toBe(false);
    expect(isForbiddenOrNotFoundError(new Error("Network Error"))).toBe(false);
  });
});
