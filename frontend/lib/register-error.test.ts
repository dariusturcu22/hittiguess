import { describe, expect, it } from "vitest";

import { ACCOUNT_TAKEN_MESSAGE, REGISTER_FAILED_MESSAGE, REGISTRATION_PAUSED_MESSAGE, registerErrorMessage } from "./register-error";

describe("registerErrorMessage", () => {
  it("says that new accounts are paused on a 503", () => {
    const error = { response: { status: 503, data: { message: "server text" } } };

    expect(registerErrorMessage(error)).toBe(REGISTRATION_PAUSED_MESSAGE);
  });

  it("says that the name or email is taken on a 409", () => {
    const error = { response: { status: 409, data: { message: "Username or email already in use" } } };

    expect(registerErrorMessage(error)).toBe(ACCOUNT_TAKEN_MESSAGE);
  });

  it("shows the generic message for any other failure", () => {
    expect(registerErrorMessage(new Error("network down"))).toBe(REGISTER_FAILED_MESSAGE);
    expect(registerErrorMessage({ response: { status: 500 } })).toBe(REGISTER_FAILED_MESSAGE);
  });
});
