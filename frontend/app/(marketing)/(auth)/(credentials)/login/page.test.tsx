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
    expect((await screen.findAllByText(/too small/i)).length).toBeGreaterThan(0);
    expect(loginMutate).not.toHaveBeenCalled();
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
    await waitFor(() => expect(toastError).toHaveBeenCalledWith(
      "New sign-ups are paused during high demand. Please check back soon.",
      { id: "oauth-sign-in-error" },
    ));
  });

  it("redirects to /playlists after successful password login without 2FA", async () => {
    render(<LoginPage />);
    act(() => loginMutationCallbacks.onSuccess?.({ id: 1, username: "alex" }));
    expect(loginPush).toHaveBeenCalledWith("/playlists");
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

    expect(screen.getByRole("heading", { name: "Two-factor authentication" })).toBeVisible();
    expect(screen.getByLabelText("Authentication or backup code")).toBeVisible();
    expect(screen.getByRole("button", { name: "Verify and log in" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Back to login" })).toBeVisible();
  });

  it("submits 2FA code and redirects on success", async () => {
    render(<LoginPage />);
    act(() => loginMutationCallbacks.onSuccess?.({ twoFactorRequired: true, pendingToken: "pending-jwt-token" }));

    const codeInput = screen.getByLabelText("Authentication or backup code");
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
    expect(loginPush).toHaveBeenCalledWith("/playlists");
  });

  it("submits one-time backup code and redirects on success", async () => {
    loginSearchParams = new URLSearchParams("returnTo=/settings");
    render(<LoginPage />);
    act(() => loginMutationCallbacks.onSuccess?.({ twoFactorRequired: true, pendingToken: "pending-jwt-token" }));

    const codeInput = screen.getByLabelText("Authentication or backup code");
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

    const codeInput = screen.getByLabelText("Authentication or backup code");
    fireEvent.change(codeInput, { target: { value: "000000" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify and log in" }));

    act(() =>
      verifyTwoFactorCallbacks.onError?.({
        response: { status: UNAUTHORIZED_STATUS, data: { message: "Invalid verification code" } },
      }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid verification code");
    expect(toastError).toHaveBeenCalledWith("Invalid verification code");
  });

  it("opens the code step when a Google sign-in hands over a two-factor token", async () => {
    window.history.replaceState(null, "", "/login#twoFactorPendingToken=fragment-pending-token");
    render(<LoginPage />);

    expect(await screen.findByRole("heading", { name: "Two-factor authentication" })).toBeVisible();
    expect(window.location.hash).toBe("");

    fireEvent.change(screen.getByLabelText("Authentication or backup code"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify and log in" }));

    expect(verifyTwoFactorMutate).toHaveBeenCalledWith({
      data: { pendingToken: "fragment-pending-token", code: "123456" },
    });
  });

  it("preserves returnTo when Google 2FA handoff triggers before returnTo resolves", async () => {
    window.history.replaceState(null, "", "/login#twoFactorPendingToken=fragment-pending-token");
    const renderResult = render(<LoginPage />);

    expect(await screen.findByRole("heading", { name: "Two-factor authentication" })).toBeVisible();

    loginSearchParams = new URLSearchParams("returnTo=/playlists/join/code123");
    renderResult.rerender(<LoginPage />);

    fireEvent.change(screen.getByLabelText("Authentication or backup code"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify and log in" }));
    act(() => verifyTwoFactorCallbacks.onSuccess?.({ id: 1, username: "alex" }));

    expect(loginPush).toHaveBeenCalledWith("/playlists/join/code123");
  });

  it("returns to credentials form when clicking Back to login", async () => {
    render(<LoginPage />);
    act(() => loginMutationCallbacks.onSuccess?.({ twoFactorRequired: true, pendingToken: "pending-jwt-token" }));

    expect(screen.getByRole("heading", { name: "Two-factor authentication" })).toBeVisible();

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
    expect(toastError).toHaveBeenCalledWith(NOT_VERIFIED_MESSAGE);
    expect(await screen.findByText(/isn't verified yet/i)).toBeVisible();
  });

  it("surfaces a generic error toast for other bad logins", () => {
    render(<LoginPage />);
    act(() =>
      loginMutationCallbacks.onError?.(
        {
          response: { status: UNAUTHORIZED_STATUS, data: { message: "Wrong password" } },
        },
        LOGIN_VARIABLES,
      ),
    );
    expect(toastError).toHaveBeenCalledWith("Invalid email or password.");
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

    fireEvent.click(screen.getByRole("button", { name: /resend verification email/i }));
    expect(resendMutate).toHaveBeenCalledWith({ data: { email: "player@example.com" } });
  });

  it("toasts confirmation after resending verification", () => {
    render(<LoginPage />);
    act(() => resendMutationCallbacks.onSuccess?.());
    expect(toastSuccess).toHaveBeenCalled();
  });

  it("toasts an error when resending verification fails", () => {
    render(<LoginPage />);
    act(() => resendMutationCallbacks.onError?.(new Error("network failure")));
    expect(toastError).toHaveBeenCalledWith("Couldn't send the email. Try again in a moment.");
  });
});
