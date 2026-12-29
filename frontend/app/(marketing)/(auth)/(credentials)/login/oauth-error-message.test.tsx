import { render, screen } from "@testing-library/react";
import { StrictMode, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import LoginPage from "./page";

const GOOGLE_FAILED_MESSAGE = "Google sign-in failed. Try again or use email and password.";
const searchParams = new URLSearchParams("error=oauth_failed");

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => searchParams,
}));
vi.mock("@/hooks/generated/suspended-account-data/suspended-account-data", () => ({
  useSignInSuspended: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@/hooks/generated/authentication-management/authentication-management", () => ({
  useLogin: () => ({ mutate: vi.fn(), isPending: false }),
  useVerifyTwoFactor: () => ({ mutate: vi.fn(), isPending: false }),
  useResendVerification: () => ({ mutate: vi.fn(), isPending: false }),
}));

describe("OAuth error message", () => {
  it("shows one message in the page when StrictMode runs the effect twice", async () => {
    render(
      <StrictMode>
        <LoginPage />
      </StrictMode>,
    );
    expect(await screen.findAllByText(GOOGLE_FAILED_MESSAGE)).toHaveLength(1);
  });
});
