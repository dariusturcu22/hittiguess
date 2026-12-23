import { render, screen } from "@testing-library/react";
import { StrictMode, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { Toaster } from "@/components/shadcn/sonner";

import LoginPage from "./page";

const SETTLE_MILLISECONDS = 100;
const searchParams = new URLSearchParams("error=oauth_failed");

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => searchParams,
}));
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "dark" }) }));
vi.mock("@/hooks/generated/suspended-account-data/suspended-account-data", () => ({
  useSignInSuspended: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@/hooks/generated/authentication-management/authentication-management", () => ({
  useLogin: () => ({ mutate: vi.fn(), isPending: false }),
  useVerifyTwoFactor: () => ({ mutate: vi.fn(), isPending: false }),
  useResendVerification: () => ({ mutate: vi.fn(), isPending: false }),
}));

describe("OAuth error toast", () => {
  it("shows one toast when StrictMode runs the effect twice", async () => {
    render(
      <StrictMode>
        <Toaster />
        <LoginPage />
      </StrictMode>,
    );
    await screen.findByText("Google sign-in failed. Try again or use email and password.");
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MILLISECONDS));
    expect(document.querySelectorAll("[data-sonner-toast]")).toHaveLength(1);
  });
});
