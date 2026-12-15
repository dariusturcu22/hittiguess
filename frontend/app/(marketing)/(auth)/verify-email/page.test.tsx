import { render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import VerifyEmailPage from "./page";

const verifyMutate = vi.fn();

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

let verifySearchParams = new URLSearchParams("token=verify-token");

vi.mock("next/navigation", () => ({
  useSearchParams: () => verifySearchParams,
}));

vi.mock("@/hooks/generated/authentication-management/authentication-management", () => ({
  useVerifyEmail: () => ({ mutate: verifyMutate, isPending: false }),
}));

describe("VerifyEmailPage", () => {
  beforeEach(() => {
    verifySearchParams = new URLSearchParams("token=verify-token");
    verifyMutate.mockReset();
    verifyMutate.mockImplementation((_args, options) => options?.onSuccess?.());
  });

  it("verifies the link token and points at login", async () => {
    render(<VerifyEmailPage />);

    expect(verifyMutate).toHaveBeenCalledWith(
      { data: { token: "verify-token" } },
      expect.anything(),
    );
    await waitFor(() => expect(screen.getByText("Email verified")).toBeVisible());
  });

  it("shows the link expired heading, not Verifying, when the link has no token", () => {
    verifySearchParams = new URLSearchParams();

    render(<VerifyEmailPage />);

    expect(screen.getByRole("heading", { name: "Link expired" })).toBeVisible();
    expect(screen.queryByText("Verifying...")).toBeNull();
    expect(verifyMutate).not.toHaveBeenCalled();
  });
});
