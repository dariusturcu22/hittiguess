import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { TermsConsentGate } from "./terms-consent-gate";

const acceptMutate = vi.fn();
const logoutMock = vi.fn();
const state: { user: { id: number; termsAcceptanceRequired: boolean } | undefined } = {
  user: undefined,
};

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/hooks/generated/authentication-management/authentication-management", () => ({
  useLogout: () => ({ mutate: logoutMock, isPending: false }),
}));

vi.mock("@/hooks/generated/user-management/user-management", () => ({
  getGetCurrentUserQueryKey: () => ["/api/users/me"],
  useGetCurrentUser: () => ({ data: state.user }),
  useAcceptCurrentTerms: () => ({ mutate: acceptMutate, isPending: false }),
}));

function renderGate() {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <TermsConsentGate />
    </QueryClientProvider>,
  );
}

describe("TermsConsentGate", () => {
  beforeEach(() => {
    acceptMutate.mockReset();
    logoutMock.mockReset();
    state.user = undefined;
  });

  it("renders nothing when acceptance is not required", () => {
    state.user = { id: 1, termsAcceptanceRequired: false };
    renderGate();

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("requires checking the box before accepting and links to both policies", () => {
    state.user = { id: 1, termsAcceptanceRequired: true };
    renderGate();

    const acceptButton = screen.getByRole("button", { name: "Accept and continue" });
    expect(acceptButton).toBeDisabled();
    expect(screen.getByRole("link", { name: "Terms of Service" })).toHaveAttribute("href", "/terms");
    expect(screen.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("href", "/privacy");

    fireEvent.click(screen.getByRole("checkbox"));
    expect(acceptButton).toBeEnabled();
    fireEvent.click(acceptButton);

    expect(acceptMutate).toHaveBeenCalledTimes(1);
  });
});
