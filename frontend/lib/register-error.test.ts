import { describe, expect, it } from "vitest";

import { REGISTER_FAILED_MESSAGE, registerErrorMessage } from "./register-error";

const WAITLIST_MESSAGE = "New sign-ups are paused while we keep up with demand. Please check back soon.";

describe("registerErrorMessage", () => {
  it("shows the server's waitlist message on a 503", () => {
    const error = { response: { status: 503, data: { message: WAITLIST_MESSAGE } } };

    expect(registerErrorMessage(error)).toBe(WAITLIST_MESSAGE);
  });

  it("shows the generic message for a duplicate account conflict", () => {
    const error = { response: { status: 409, data: { message: "Username or email already in use" } } };

    expect(registerErrorMessage(error)).toBe(REGISTER_FAILED_MESSAGE);
  });

  it("shows the generic message when there is no response", () => {
    expect(registerErrorMessage(new Error("network down"))).toBe(REGISTER_FAILED_MESSAGE);
  });

  it("shows the generic message on a 503 without a body message", () => {
    const error = { response: { status: 503, data: {} } };

    expect(registerErrorMessage(error)).toBe(REGISTER_FAILED_MESSAGE);
  });
});
