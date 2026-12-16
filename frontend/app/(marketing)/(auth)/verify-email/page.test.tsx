import { render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import VerifyEmailPage from "./page";

const verifyMutate = vi.fn();

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

vi.mock("@/hooks/generated/authentication-management/authentication-management", () => ({
  useVerifyEmail: () => ({ mutate: verifyMutate, isPending: false }),
}));

describe("VerifyEmailPage", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/verify-email#token=verify-token");
    verifyMutate.mockReset();
    verifyMutate.mockImplementation((_args, options) => options?.onSuccess?.());
  });

  it("verifies the link token and points at login", async () => {
    render(<VerifyEmailPage />);

    await waitFor(() => expect(screen.getByText("Email verified")).toBeVisible());
    expect(verifyMutate).toHaveBeenCalledWith(
      { data: { token: "verify-token" } },
      expect.anything(),
    );
    expect(window.location.href).not.toContain("verify-token");
  });

  it("still accepts a link that carries the token in the query", async () => {
    window.history.replaceState(null, "", "/verify-email?token=query-token");

    render(<VerifyEmailPage />);

    await waitFor(() => expect(verifyMutate).toHaveBeenCalledWith(
      { data: { token: "query-token" } },
      expect.anything(),
    ));
    expect(window.location.search).toBe("");
  });

  it("shows the link expired heading, not Verifying, when the link has no token", async () => {
    window.history.replaceState(null, "", "/verify-email");

    render(<VerifyEmailPage />);

    await waitFor(() => expect(screen.getByRole("heading", { name: "Link expired" })).toBeVisible());
    expect(screen.queryByText("Verifying...")).toBeNull();
    expect(verifyMutate).not.toHaveBeenCalled();
  });
});
