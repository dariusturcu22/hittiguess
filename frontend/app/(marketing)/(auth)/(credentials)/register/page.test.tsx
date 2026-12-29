import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import RegisterPage from "./page";

const registerMutate = vi.fn();
const resendMutate = vi.fn();
let registerSearchParams = new URLSearchParams();
type RegisterVariables = { data: { email: string } };
type RegisterCallbacks = {
  onSuccess?: (data: unknown, variables: RegisterVariables) => void;
  onError?: (error: unknown) => void;
};
const REGISTERED: RegisterVariables = { data: { email: "player@example.com" } };
let registerMutationCallbacks: RegisterCallbacks = {};

vi.mock("next/navigation", () => ({
  useSearchParams: () => registerSearchParams,
}));
vi.mock("@/hooks/generated/authentication-management/authentication-management", () => ({
  useResendVerification: () => ({ mutate: resendMutate, isPending: false }),
  useRegister: (options?: { mutation?: RegisterCallbacks }) => {
    registerMutationCallbacks = options?.mutation ?? {};
    return { mutate: registerMutate, isPending: false };
  },
}));

describe("RegisterPage", () => {
  beforeEach(() => {
    registerMutate.mockReset();
    resendMutate.mockReset();
    registerSearchParams = new URLSearchParams();
  });

  it("rejects mismatched passwords", async () => {
    render(<RegisterPage />);
    const passwordField = screen.getByLabelText("Password");
    const confirmationField = screen.getByLabelText("Repeat it");
    fireEvent.change(passwordField, { target: { value: "CorrectHorseBatteryStaple1!" } });
    fireEvent.change(confirmationField, { target: { value: "DifferentHorseBatteryStaple1!" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText("Passwords do not match")).toBeInTheDocument();
    expect(registerMutate).not.toHaveBeenCalled();
  });

  it("requires accepting the age and policy checkbox before submitting", async () => {
    render(<RegisterPage />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "player" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "player@example.com" } });
    const passwordField = screen.getByLabelText("Password");
    const confirmationField = screen.getByLabelText("Repeat it");
    fireEvent.change(passwordField, { target: { value: "CorrectHorseBatteryStaple1!" } });
    fireEvent.change(confirmationField, { target: { value: "CorrectHorseBatteryStaple1!" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(
      await screen.findByText("Confirm that you are at least 16 and accept the Terms and Privacy Policy"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Terms of Service" })).toHaveAttribute("href", "/terms");
    expect(screen.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("href", "/privacy");
    expect(registerMutate).not.toHaveBeenCalled();
  });

  it("submits matching valid details", async () => {
    render(<RegisterPage />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "player" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "player@example.com" } });
    const passwordField = screen.getByLabelText("Password");
    const confirmationField = screen.getByLabelText("Repeat it");
    fireEvent.change(passwordField, { target: { value: "CorrectHorseBatteryStaple1!" } });
    fireEvent.change(confirmationField, { target: { value: "CorrectHorseBatteryStaple1!" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() =>
      expect(registerMutate).toHaveBeenCalledWith({
        data: {
          username: "player",
          email: "player@example.com",
          password: "CorrectHorseBatteryStaple1!",
          acceptedTerms: true,
        },
      }),
    );
  });

  it("returns to the join prompt after signup when one was requested", async () => {
    registerSearchParams = new URLSearchParams("returnTo=/playlists/join/abc123");
    render(<RegisterPage />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "player" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "player@example.com" } });
    const passwordField = screen.getByLabelText("Password");
    const confirmationField = screen.getByLabelText("Repeat it");
    fireEvent.change(passwordField, { target: { value: "CorrectHorseBatteryStaple1!" } });
    fireEvent.change(confirmationField, { target: { value: "CorrectHorseBatteryStaple1!" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(registerMutate).toHaveBeenCalled());
    act(() => registerMutationCallbacks.onSuccess?.({}, REGISTERED));
    expect(screen.getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login?returnTo=%2Fplaylists%2Fjoin%2Fabc123");
  });

  it("keeps the email step on screen and can send the email again", () => {
    render(<RegisterPage />);
    act(() => registerMutationCallbacks.onSuccess?.({}, REGISTERED));

    expect(screen.getByRole("heading", { name: "Check your email" })).toBeVisible();
    expect(screen.getByText(/player@example.com/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Send the email again" }));

    expect(resendMutate).toHaveBeenCalledWith(REGISTERED);
  });

  it("explains each wrong field in plain words", async () => {
    render(<RegisterPage />);
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByText("Use 3 to 20 characters.")).toBeVisible();
    expect(screen.getByText("Enter a valid email.")).toBeVisible();
    expect(screen.getByText("Use 6 to 128 characters.")).toBeVisible();
    expect(screen.queryByText(/too small|invalid/i)).toBeNull();
    expect(document.querySelector("form")).toHaveAttribute("novalidate");
  });

  it("shows a taken name in the form and keeps what was typed", () => {
    render(<RegisterPage />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "player" } });
    act(() => registerMutationCallbacks.onError?.({ response: { status: 409 } }));

    expect(screen.getByRole("alert")).toHaveTextContent("That name or email is already taken.");
    expect(screen.getByLabelText("Name")).toHaveValue("player");
  });

  it("opens the policies in a new tab, so the typed values stay", () => {
    render(<RegisterPage />);

    expect(screen.getByRole("link", { name: "Terms of Service" })).toHaveAttribute("target", "_blank");
    expect(screen.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("target", "_blank");
  });

  it("carries the return target on the Google link", () => {
    registerSearchParams = new URLSearchParams("returnTo=/groups/join/abc123");
    render(<RegisterPage />);

    expect(screen.getByRole("link", { name: "Continue with Google" })).toHaveAttribute(
      "href",
      expect.stringContaining("returnTo=%2Fgroups%2Fjoin%2Fabc123"),
    );
  });
});
