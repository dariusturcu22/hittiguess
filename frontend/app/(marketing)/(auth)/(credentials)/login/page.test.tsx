import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import LoginPage from "./page";

const { toastError, toastSuccess } = vi.hoisted(() => ({ toastError: vi.fn(), toastSuccess: vi.fn() }));
const resendMutate = vi.fn();
const loginMutate = vi.fn();
const verifyTwoFactorMutate = vi.fn();
const loginPush = vi.fn();
let loginSearchParams = new URLSearchParams();
type LoginErrorHandler = (error: unknown, variables: { data: { email: string } }) => void;
let loginMutationCallbacks: { onSuccess?: (data: unknown) => void; onError?: LoginErrorHandler } = {};
let resendMutationCallbacks: { onSuccess?: () => void; onError?: (error: unknown) => void } = {};
let verifyTwoFactorCallbacks: { onSuccess?: (data: unknown) => void; onError?: (error: unknown) => void } = {};

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: loginPush }),
  useSearchParams: () => loginSearchParams,
}));
vi.mock("@/hooks/generated/authentication-management/authentication-management", () => ({
  useLogin: (options?: { mutation?: { onSuccess?: (data: unknown) => void; onError?: LoginErrorHandler } }) => {
    loginMutationCallbacks = options?.mutation ?? {};
    return { mutate: loginMutate, isPending: false };
  },
  useVerifyTwoFactor: (options?: { mutation?: { onSuccess?: (data: unknown) => void; onError?: (error: unknown) => void } }) => {
    verifyTwoFactorCallbacks = options?.mutation ?? {};
    return { mutate: verifyTwoFactorMutate, isPending: false };
  },
  useResendVerification: (options?: { mutation?: { onSuccess?: () => void; onError?: (error: unknown) => void } }) => {
    resendMutationCallbacks = options?.mutation ?? {};
    return { mutate: resendMutate, isPending: false };
  },
}));

const signInSuspendedMutate = vi.fn();
const exportMutate = vi.fn();
const deleteMutate = vi.fn();
let signInSuspendedCallbacks: { onSuccess?: (data: unknown) => void } = {};

vi.mock("@/hooks/generated/suspended-account-data/suspended-account-data", () => ({
  useSignInSuspended: (options?: { mutation?: { onSuccess?: (data: unknown) => void } }) => {
    signInSuspendedCallbacks = options?.mutation ?? {};
    return { mutate: signInSuspendedMutate, isPending: false };
  },
  useVerifySuspendedTwoFactor: () => ({ mutate: vi.fn(), isPending: false }),
  useExportSuspendedAccountData: () => ({ mutate: exportMutate, isPending: false }),
  useDeleteSuspendedAccount: () => ({ mutate: deleteMutate, isPending: false }),
}));

vi.mock("sonner", () => ({ toast: { error: toastError, success: toastSuccess } }));

const FORBIDDEN_STATUS = 403;
const UNAUTHORIZED_STATUS = 401;
const NOT_VERIFIED_MESSAGE = "Email not verified, check your inbox for a verification link";
const LOGIN_VARIABLES = { data: { email: "player@example.com" } };

describe("LoginPage", () => {
  beforeEach(() => {
    toastError.mockReset();
    toastSuccess.mockReset();
    resendMutate.mockReset();
    loginMutate.mockReset();
    verifyTwoFactorMutate.mockReset();
    loginPush.mockReset();
    loginSearchParams = new URLSearchParams();
  });

  it("offers a suspended account only its data and deletion", async () => {
    render(<LoginPage />);
    expect(screen.queryByRole("button", { name: "Download or delete my data" })).toBeNull();
    act(() => {
      loginMutationCallbacks.onError?.(
        { response: { status: FORBIDDEN_STATUS, data: { message: "This account is suspended" } } },
        { data: { email: "player@example.com", password: "secret-password" } } as { data: { email: string } },
      );
    });
    fireEvent.click(screen.getByRole("button", { name: "Download or delete my data" }));
    expect(signInSuspendedMutate).toHaveBeenCalledWith({ data: { email: "player@example.com", password: "secret-password" } });

    act(() => signInSuspendedCallbacks.onSuccess?.({ accountDataToken: "data-token" }));

    fireEvent.click(screen.getByRole("button", { name: "Download my data" }));
    expect(exportMutate).toHaveBeenCalledWith({ data: { accountDataToken: "data-token" } });
    expect(deleteMutate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Delete account" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete for good" }));
    expect(deleteMutate).toHaveBeenCalledWith({ data: { accountDataToken: "data-token" } });
  });

  it("takes a suspended Google sign-in from the fragment and clears it", () => {
    window.history.replaceState(null, "", "/login?error=account_suspended#accountDataToken=data-token");
    render(<LoginPage />);
    expect(screen.getByRole("button", { name: "Download my data" })).toBeTruthy();
    expect(window.location.hash).toBe("");
  });

  it("does not submit invalid credentials", async () => {
    render(<LoginPage />);
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));
    expect(await screen.findByText("Enter a valid email.")).toBeVisible();
    expect(screen.getByText("Enter your password.")).toBeVisible();
    expect(loginMutate).not.toHaveBeenCalled();
  });

  it.each(["not-an-email", "'; DROP TABLE users; --", "player@"])("refuses the email %s with a message", async (typedEmail) => {
    render(<LoginPage />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: typedEmail } });
    fireEvent.change(document.querySelector('input[type="password"]')!, { target: { value: "CorrectHorseBatteryStaple1!" } });
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));

    expect(await screen.findByText("Enter a valid email.")).toBeVisible();
    expect(loginMutate).not.toHaveBeenCalled();
    // The browser must not stop the submit first, because it can do that without a word.
    expect(document.querySelector("form")).toHaveAttribute("novalidate");
  });

  it("does not blame the password when the server cannot be reached", () => {
    render(<LoginPage />);
    act(() => loginMutationCallbacks.onError?.(new Error("network failure"), LOGIN_VARIABLES));

    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong. Try again.");
  });

  it("submits valid credentials", async () => {
    render(<LoginPage />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "player@example.com" } });
    fireEvent.change(document.querySelector('input[type="password"]')!, { target: { value: "CorrectHorseBatteryStaple1!" } });
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));
    await waitFor(() => expect(loginMutate).toHaveBeenCalledWith({ data: { email: "player@example.com", password: "CorrectHorseBatteryStaple1!", rememberMe: false } }));
  });

  it("sends remember-me when the checkbox is checked", async () => {
    render(<LoginPage />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "player@example.com" } });
    fireEvent.change(document.querySelector('input[type="password"]')!, { target: { value: "CorrectHorseBatteryStaple1!" } });
    fireEvent.click(screen.getByLabelText("Remember me"));
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));
    await waitFor(() => expect(loginMutate).toHaveBeenCalledWith({ data: { email: "player@example.com", password: "CorrectHorseBatteryStaple1!", rememberMe: true } }));
  });

  it("says sign-ups are paused when Google sign-in is refused by the waitlist", async () => {
    loginSearchParams = new URLSearchParams("error=registration_paused");
    render(<LoginPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("New accounts are paused. Try again later.");
  });

  it("redirects to the Play page after successful password login without 2FA", async () => {
    render(<LoginPage />);
    act(() => loginMutationCallbacks.onSuccess?.({ id: 1, username: "alex" }));
    expect(loginPush).toHaveBeenCalledWith("/play");
  });

  it("honors safe returnTo query parameter after successful password login", async () => {
    loginSearchParams = new URLSearchParams("returnTo=/playlists/join/code123");
    render(<LoginPage />);
    act(() => loginMutationCallbacks.onSuccess?.({ id: 1, username: "alex" }));
    expect(loginPush).toHaveBeenCalledWith("/playlists/join/code123");
  });

  it("renders second step when 2FA is required", async () => {
    render(<LoginPage />);
    act(() => loginMutationCallbacks.onSuccess?.({ twoFactorRequired: true, pendingToken: "pending-jwt-token" }));

    expect(screen.getByRole("heading", { name: "Two-step sign-in" })).toBeVisible();
    expect(screen.getByLabelText("Code")).toBeVisible();
    expect(screen.getByRole("button", { name: "Verify and log in" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Back to login" })).toBeVisible();
  });

  it("submits 2FA code and redirects on success", async () => {
    render(<LoginPage />);
    act(() => loginMutationCallbacks.onSuccess?.({ twoFactorRequired: true, pendingToken: "pending-jwt-token" }));

    const codeInput = screen.getByLabelText("Code");
    fireEvent.change(codeInput, { target: { value: "123456" } });

    const verifyButton = screen.getByRole("button", { name: "Verify and log in" });
    fireEvent.click(verifyButton);

    expect(verifyTwoFactorMutate).toHaveBeenCalledWith({
      data: {
        pendingToken: "pending-jwt-token",
        code: "123456",
      },
    });

    act(() => verifyTwoFactorCallbacks.onSuccess?.({ id: 1, username: "alex" }));
    expect(toastSuccess).toHaveBeenCalledWith("Logged in successfully.");
    expect(loginPush).toHaveBeenCalledWith("/play");
  });

  it("submits one-time backup code and redirects on success", async () => {
    loginSearchParams = new URLSearchParams("returnTo=/settings");
    render(<LoginPage />);
    act(() => loginMutationCallbacks.onSuccess?.({ twoFactorRequired: true, pendingToken: "pending-jwt-token" }));

    const codeInput = screen.getByLabelText("Code");
    fireEvent.change(codeInput, { target: { value: "ABCDEFGH23" } });

    fireEvent.click(screen.getByRole("button", { name: "Verify and log in" }));

    expect(verifyTwoFactorMutate).toHaveBeenCalledWith({
      data: {
        pendingToken: "pending-jwt-token",
        code: "ABCDEFGH23",
      },
    });

    act(() => verifyTwoFactorCallbacks.onSuccess?.({ id: 1, username: "alex" }));
    expect(loginPush).toHaveBeenCalledWith("/settings");
  });

  it("displays error when 2FA verification fails", async () => {
    render(<LoginPage />);
    act(() => loginMutationCallbacks.onSuccess?.({ twoFactorRequired: true, pendingToken: "pending-jwt-token" }));

    const codeInput = screen.getByLabelText("Code");
    fireEvent.change(codeInput, { target: { value: "000000" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify and log in" }));

    act(() =>
      verifyTwoFactorCallbacks.onError?.({
        response: { status: UNAUTHORIZED_STATUS, data: { message: "Invalid verification code" } },
      }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid verification code");
    expect(toastError).not.toHaveBeenCalled();
  });

  it("opens the code step when a Google sign-in hands over a two-factor token", async () => {
    window.history.replaceState(null, "", "/login#twoFactorPendingToken=fragment-pending-token");
    render(<LoginPage />);

    expect(await screen.findByRole("heading", { name: "Two-step sign-in" })).toBeVisible();
    expect(window.location.hash).toBe("");

    fireEvent.change(screen.getByLabelText("Code"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify and log in" }));

    expect(verifyTwoFactorMutate).toHaveBeenCalledWith({
      data: { pendingToken: "fragment-pending-token", code: "123456" },
    });
  });

  it("preserves returnTo when Google 2FA handoff triggers before returnTo resolves", async () => {
    window.history.replaceState(null, "", "/login#twoFactorPendingToken=fragment-pending-token");
    const renderResult = render(<LoginPage />);

    expect(await screen.findByRole("heading", { name: "Two-step sign-in" })).toBeVisible();

    loginSearchParams = new URLSearchParams("returnTo=/playlists/join/code123");
    renderResult.rerender(<LoginPage />);

    fireEvent.change(screen.getByLabelText("Code"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify and log in" }));
    act(() => verifyTwoFactorCallbacks.onSuccess?.({ id: 1, username: "alex" }));

    expect(loginPush).toHaveBeenCalledWith("/playlists/join/code123");
  });

  it("returns to credentials form when clicking Back to login", async () => {
    render(<LoginPage />);
    act(() => loginMutationCallbacks.onSuccess?.({ twoFactorRequired: true, pendingToken: "pending-jwt-token" }));

    expect(screen.getByRole("heading", { name: "Two-step sign-in" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Back to login" }));

    expect(screen.getByRole("heading", { name: "Welcome back" })).toBeVisible();
    expect(screen.getByLabelText("Email")).toBeVisible();
  });

  it("tells an unverified account why it cannot log in", async () => {
    render(<LoginPage />);
    act(() =>
      loginMutationCallbacks.onError?.(
        {
          response: { status: FORBIDDEN_STATUS, data: { message: NOT_VERIFIED_MESSAGE } },
        },
        LOGIN_VARIABLES,
      ),
    );
    expect(toastError).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(await screen.findByText(/open the link we sent to your email/i)).toBeVisible();
  });

  it("keeps a failed login message in the form until the next try", async () => {
    render(<LoginPage />);
    act(() =>
      loginMutationCallbacks.onError?.(
        {
          response: { status: UNAUTHORIZED_STATUS, data: { message: "Wrong password" } },
        },
        LOGIN_VARIABLES,
      ),
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Invalid email or password.");
    expect(toastError).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "player@example.com" } });
    fireEvent.change(document.querySelector('input[type="password"]')!, { target: { value: "CorrectHorseBatteryStaple1!" } });
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("resends verification email on click", async () => {
    render(<LoginPage />);
    act(() =>
      loginMutationCallbacks.onError?.(
        {
          response: { status: FORBIDDEN_STATUS, data: { message: NOT_VERIFIED_MESSAGE } },
        },
        LOGIN_VARIABLES,
      ),
    );

    fireEvent.click(screen.getByRole("button", { name: "Send the email again" }));
    expect(resendMutate).toHaveBeenCalledWith({ data: { email: "player@example.com" } });
  });

  it.each([
    ["confirms the resent email", () => resendMutationCallbacks.onSuccess?.(), "We sent a new link."],
    ["says when the email could not be sent", () => resendMutationCallbacks.onError?.(new Error("network failure")), "Couldn't send the email. Try again in a moment."],
  ])("%s beside the button", (_case, settle, message) => {
    render(<LoginPage />);
    act(() =>
      loginMutationCallbacks.onError?.(
        { response: { status: FORBIDDEN_STATUS, data: { message: NOT_VERIFIED_MESSAGE } } },
        LOGIN_VARIABLES,
      ),
    );
    act(() => settle());
    expect(screen.getByText(message)).toBeVisible();
  });
});
