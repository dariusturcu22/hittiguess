import { getGetActiveMembershipQueryKey } from "@/hooks/generated/group-management/group-management";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import AccountSettingsPage from "./page";

const routerPush = vi.fn();
const toastMocks = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
}));

const statistics = vi.hoisted(() => vi.fn());
const updateUserMutate = vi.fn();
const deleteUserMutate = vi.fn();
const setupTwoFactorMutate = vi.fn();
const confirmTwoFactorMutate = vi.fn();
const disableTwoFactorMutate = vi.fn();
const uploadOwnAvatarMutate = vi.fn();
const exportPersonalDataMock = vi.fn();
const queryClientClear = vi.fn();
const queryClientInvalidateQueries = vi.fn();

let mockCurrentUser: {
  id: number;
  username: string;
  email: string;
  provider?: string;
  twoFactorEnabled?: boolean;
} = {
  id: 42,
  username: "melody_master",
  email: "melody@example.com",
  provider: "LOCAL",
  twoFactorEnabled: false,
};

vi.mock("@/hooks/game-history", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/hooks/game-history")>(),
  useHistoryStatistics: statistics,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPush }),
}));

vi.mock("sonner", () => ({
  toast: toastMocks,
}));

vi.mock("qrcode", () => ({
  default: {
    toDataURL: vi.fn(async () => "data:image/png;base64,mock-qr-code"),
  },
}));

vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();
  return {
    ...actual,
    useQueryClient: () => ({
      clear: queryClientClear,
      invalidateQueries: queryClientInvalidateQueries,
      getQueryData: () => undefined,
    }),
  };
});

vi.mock("@/hooks/generated/user-management/user-management", () => ({
  useGetCurrentUser: () => ({
    data: mockCurrentUser,
    isLoading: false,
  }),
  useUpdateUser: () => ({
    mutate: updateUserMutate,
    isPending: false,
  }),
  useDeleteUser: () => ({
    mutate: deleteUserMutate,
    isPending: false,
  }),
  exportPersonalData: () => exportPersonalDataMock(),
  getGetCurrentUserQueryKey: () => ["/api/users/me"],
}));

vi.mock("@/hooks/generated/authentication-management/authentication-management", () => ({
  useSetupTwoFactor: () => ({
    mutate: setupTwoFactorMutate,
    isPending: false,
  }),
  useConfirmTwoFactor: () => ({
    mutate: confirmTwoFactorMutate,
    isPending: false,
  }),
  useDisableTwoFactor: () => ({
    mutate: disableTwoFactorMutate,
    isPending: false,
  }),
}));

vi.mock("@/hooks/generated/pixel-art-images/pixel-art-images", () => ({
  useChooseOwnPicture: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteOwnAvatar: () => ({ mutate: vi.fn(), isPending: false }),
  useUploadOwnAvatar: () => ({
    mutate: uploadOwnAvatarMutate,
    isPending: false,
  }),
}));

vi.mock("@/lib/profile-picture", () => ({
  prepareProfilePicture: vi.fn(async () => new Blob(["pixels"], { type: "image/png" })),
}));

function renderWithClient(component: ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      {component}
    </QueryClientProvider>,
  );
}

function startTwoFactorSetup() {
  setupTwoFactorMutate.mockImplementation((variables, callbacks) => {
    callbacks?.onSuccess?.({
      secret: "JBSWY3DPEHPK3PXP",
      provisioningUri: "otpauth://totp/hittiguess:melody_master?secret=JBSWY3DPEHPK3PXP&issuer=hittiguess",
    });
  });
  renderWithClient(<AccountSettingsPage />);
  return act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Turn on" }));
  });
}

describe("AccountSettingsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    statistics.mockReturnValue({ data: { gamesPlayed: 24, wins: 9 } });
    mockCurrentUser = {
      id: 42,
      username: "melody_master",
      email: "melody@example.com",
      provider: "LOCAL",
      twoFactorEnabled: false,
    };
    document.cookie = "session_hint=active; path=/";
    globalThis.URL.createObjectURL = vi.fn(() => "blob:export-url");
    globalThis.URL.revokeObjectURL = vi.fn();
    Object.assign(navigator, {
      clipboard: {
        writeText: vi.fn(async () => undefined),
      },
    });
  });

  it("initializes form inputs with current user credentials and form attributes", () => {
    renderWithClient(<AccountSettingsPage />);

    const usernameInput = screen.getByLabelText("Name");
    const emailInput = screen.getByLabelText("Email");

    expect(usernameInput).toHaveValue(mockCurrentUser.username);
    expect(emailInput).toHaveValue(mockCurrentUser.email);
    expect(usernameInput).toHaveAttribute("autocomplete", "username");
    expect(usernameInput).toHaveAttribute("inputmode", "text");
    expect(emailInput).toHaveAttribute("autocomplete", "email");
    expect(emailInput).toHaveAttribute("inputmode", "email");
    expect(usernameInput.closest("form")).toHaveAttribute("novalidate");
    expect(usernameInput).toHaveAttribute("aria-invalid", "false");
    expect(emailInput).toHaveAttribute("aria-invalid", "false");
  });

  it("keeps email read-only for accounts managed by another provider", () => {
    mockCurrentUser.provider = "GOOGLE";

    renderWithClient(<AccountSettingsPage />);

    expect(screen.getByLabelText("Email")).toBeDisabled();
  });

  it("validates username length before submitting profile update", () => {
    renderWithClient(<AccountSettingsPage />);

    const usernameInput = screen.getByLabelText("Name");
    fireEvent.change(usernameInput, { target: { value: "ab" } });

    const submitButton = screen.getByRole("button", { name: "Save" });
    fireEvent.click(submitButton);

    expect(updateUserMutate).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Use 3 to 20 characters.");
    expect(toastMocks.error).toHaveBeenCalledWith("Use 3 to 20 characters.");
    expect(usernameInput).toHaveAttribute("aria-invalid", "true");
  });

  it("validates email format before submitting profile update", () => {
    renderWithClient(<AccountSettingsPage />);

    const emailInput = screen.getByLabelText("Email");
    fireEvent.change(emailInput, { target: { value: "not-an-email" } });

    const submitButton = screen.getByRole("button", { name: "Save" });
    fireEvent.click(submitButton);

    expect(updateUserMutate).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a valid email.");
    expect(toastMocks.error).toHaveBeenCalledWith("Enter a valid email.");
    expect(emailInput).toHaveAttribute("aria-invalid", "true");
  });

  it("submits valid profile changes and handles success", () => {
    updateUserMutate.mockImplementation((variables, callbacks) => {
      callbacks?.onSuccess?.();
    });

    renderWithClient(<AccountSettingsPage />);

    const usernameInput = screen.getByLabelText("Name");
    fireEvent.change(usernameInput, { target: { value: "new_username" } });

    const submitButton = screen.getByRole("button", { name: "Save" });
    fireEvent.click(submitButton);

    expect(updateUserMutate).toHaveBeenCalledWith(
      {
        data: {
          username: "new_username",
          email: "melody@example.com",
        },
      },
      expect.anything(),
    );

    expect(screen.getByRole("status")).toHaveTextContent("Saved");
    expect(toastMocks.success).toHaveBeenCalledWith("Saved");
    expect(queryClientInvalidateQueries).toHaveBeenCalledWith({ queryKey: ["/api/users/me"], refetchType: "all" });
    expect(queryClientInvalidateQueries).toHaveBeenCalledWith({
      queryKey: getGetActiveMembershipQueryKey(),
      refetchType: "all",
    });
  });

  it("requires the current password to change email and confirms with a saved message", () => {
    updateUserMutate.mockImplementation((variables, callbacks) => {
      callbacks?.onSuccess?.();
    });

    renderWithClient(<AccountSettingsPage />);

    const emailInput = screen.getByLabelText("Email");
    fireEvent.change(emailInput, { target: { value: "sam.new@example.com" } });

    expect(screen.getByLabelText("Current password")).toHaveAttribute("autocomplete", "current-password");
    expect(screen.getByText("We send a link to the new address. Open it, then sign in again.")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(updateUserMutate).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Enter your password to change your email.");
    expect(screen.getByLabelText("Current password")).toHaveAttribute("aria-invalid", "true");

    fireEvent.change(screen.getByLabelText("Current password"), {
      target: { value: "CurrentPassword1!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(updateUserMutate).toHaveBeenCalledWith(
      {
        data: {
          username: "melody_master",
          email: "sam.new@example.com",
          currentPassword: "CurrentPassword1!",
        },
      },
      expect.anything(),
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Saved. Open the link we sent to sam.new@example.com.",
    );
    expect(toastMocks.success).toHaveBeenCalledWith(
      "Saved. Open the link we sent to sam.new@example.com.",
    );
  });

  it("displays server error message on failed profile update", () => {
    updateUserMutate.mockImplementation((variables, callbacks) => {
      callbacks?.onError?.({
        response: {
          data: {
            message: "Username or email already in use",
          },
        },
      });
    });

    renderWithClient(<AccountSettingsPage />);

    const submitButton = screen.getByRole("button", { name: "Save" });
    fireEvent.click(submitButton);

    expect(screen.getByRole("alert")).toHaveTextContent("Username or email already in use");
    expect(toastMocks.error).toHaveBeenCalledWith("Username or email already in use");
  });

  it("shows the fallback profile error when the server sends no message", () => {
    updateUserMutate.mockImplementation((variables, callbacks) => {
      callbacks?.onError?.(new Error(""));
    });

    renderWithClient(<AccountSettingsPage />);

    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't save. Try again.");
    expect(toastMocks.error).toHaveBeenCalledWith("Couldn't save. Try again.");
  });

  it("shows the picture, name and statistics of the account", () => {
    renderWithClient(<AccountSettingsPage />);

    const profile = screen.getByRole("region", { name: "Your profile" });
    expect(within(profile).getByText("melody_master")).toBeVisible();
    expect(within(profile).getByText("24")).toBeVisible();
    expect(within(profile).getByText("38%")).toBeVisible();
    expect(within(profile).getByRole("button", { name: "Change picture" })).toBeEnabled();
  });

  it("shows the state of two-step sign-in with the matching action", () => {
    mockCurrentUser.twoFactorEnabled = true;
    renderWithClient(<AccountSettingsPage />);

    expect(screen.getByText("On")).toBeVisible();
    expect(screen.getByRole("button", { name: "Turn off" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Turn on" })).not.toBeInTheDocument();
  });

  it("uploads a profile picture from Change picture", async () => {
    uploadOwnAvatarMutate.mockImplementation((variables, callbacks) => {
      callbacks?.onSuccess?.();
    });

    renderWithClient(<AccountSettingsPage />);

    fireEvent.click(screen.getByRole("button", { name: "Change picture" }));
    const fileInput = document.querySelector('input[type="file"]');
    expect(fileInput).not.toBeNull();

    await act(async () => {
      fireEvent.change(fileInput as HTMLInputElement, {
        target: { files: [new File(["source"], "avatar.jpg", { type: "image/jpeg" })] },
      });
    });

    await waitFor(() =>
      expect(uploadOwnAvatarMutate).toHaveBeenCalledWith(
        { data: { avatar: expect.any(Blob) } },
        expect.anything(),
      ),
    );
    expect(queryClientInvalidateQueries).toHaveBeenCalledWith(expect.objectContaining({ queryKey: ["/api/users/me"] }));
  });

  it("starts two-step setup and displays the QR code, key and code field", async () => {
    await startTwoFactorSetup();

    expect(setupTwoFactorMutate).toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Set up two-step sign-in" })).toBeVisible();
    expect(screen.getByText("Scan this with an authenticator app.")).toBeVisible();
    expect(screen.getByAltText("Two-factor authentication QR code")).toBeVisible();
    expect(screen.getByText("Or type this key")).toBeVisible();
    expect(screen.getByText("JBSW Y3DP EHPK 3PXP")).toBeVisible();

    const codeInput = screen.getByLabelText("6-digit code");
    expect(codeInput).toHaveAttribute("autocomplete", "one-time-code");
    expect(codeInput).toHaveAttribute("inputmode", "numeric");
    expect(codeInput.closest("form")).toHaveAttribute("novalidate");
    expect(codeInput).toHaveAttribute("aria-invalid", "false");
  });

  it("shows code validation in the two-step setup form when the code is empty", async () => {
    await startTwoFactorSetup();

    fireEvent.click(screen.getByRole("button", { name: "Turn on" }));

    expect(confirmTwoFactorMutate).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Enter the code from your app.");
    expect(screen.getByLabelText("6-digit code")).toHaveAttribute("aria-invalid", "true");
  });

  it("copies the two-step key", async () => {
    await startTwoFactorSetup();

    fireEvent.click(screen.getByRole("button", { name: "Copy key" }));

    expect(navigator.clipboard.writeText).toHaveBeenCalledWith("JBSWY3DPEHPK3PXP");
    expect(toastMocks.success).toHaveBeenCalledWith("Key copied");
  });

  it("confirms two-step setup and displays one-time backup codes", async () => {
    confirmTwoFactorMutate.mockImplementation((variables, callbacks) => {
      callbacks?.onSuccess?.({
        backupCodes: ["CODE111111", "CODE222222", "CODE333333"],
      });
    });

    await startTwoFactorSetup();

    const codeInput = screen.getByLabelText("6-digit code");
    fireEvent.change(codeInput, { target: { value: "123456" } });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Turn on" }));
    });

    expect(confirmTwoFactorMutate).toHaveBeenCalledWith(
      { data: { code: "123456" } },
      expect.anything(),
    );

    expect(screen.getByRole("heading", { name: "Save your backup codes" })).toBeVisible();
    expect(screen.getByText("Each code works once if you lose your phone. You see them only now.")).toBeVisible();
    expect(screen.getByText("CODE111111")).toBeVisible();
    expect(screen.getByText("CODE222222")).toBeVisible();
    expect(screen.getByText("CODE333333")).toBeVisible();
    expect(toastMocks.success).toHaveBeenCalledWith("Two-step sign-in is on");

    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith("CODE111111\nCODE222222\nCODE333333");
    expect(toastMocks.success).toHaveBeenCalledWith("Codes copied");

    fireEvent.click(screen.getByRole("button", { name: "Download" }));
    expect(URL.createObjectURL).toHaveBeenCalled();
    expect(toastMocks.success).toHaveBeenCalledWith("Codes downloaded");

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByText("CODE111111")).not.toBeInTheDocument();
  });

  it("displays error when two-step setup confirmation fails", async () => {
    confirmTwoFactorMutate.mockImplementation((variables, callbacks) => {
      callbacks?.onError?.({
        response: { data: { message: "Invalid verification code" } },
      });
    });

    await startTwoFactorSetup();

    fireEvent.change(screen.getByLabelText("6-digit code"), { target: { value: "000000" } });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Turn on" }));
    });

    expect(screen.getByRole("alert")).toHaveTextContent("Invalid verification code");
    expect(toastMocks.error).toHaveBeenCalledWith("Invalid verification code");
  });

  it("opens the turn off dialog, validates empty input and turns off two-step sign-in", async () => {
    mockCurrentUser.twoFactorEnabled = true;

    disableTwoFactorMutate.mockImplementation((variables, callbacks) => {
      callbacks?.onSuccess?.();
    });

    renderWithClient(<AccountSettingsPage />);

    expect(screen.getByText("On")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Turn off" }));

    const dialog = screen.getByRole("dialog");
    expect(screen.getByRole("heading", { name: "Turn off two-step sign-in?" })).toBeVisible();
    expect(within(dialog).getByText("Enter your password or a code.")).toBeVisible();

    const passwordInput = within(dialog).getByLabelText("Password");
    const codeInput = within(dialog).getByLabelText("Code");
    expect(passwordInput).toHaveAttribute("autocomplete", "current-password");
    expect(codeInput).toHaveAttribute("autocomplete", "one-time-code");
    expect(codeInput.closest("form")).toHaveAttribute("novalidate");

    fireEvent.click(within(dialog).getByRole("button", { name: "Turn off" }));
    expect(disableTwoFactorMutate).not.toHaveBeenCalled();
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Enter your password or a code.");
    expect(passwordInput).toHaveAttribute("aria-invalid", "true");
    expect(codeInput).toHaveAttribute("aria-invalid", "true");

    fireEvent.change(passwordInput, { target: { value: "MySecretPassword1!" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Turn off" }));

    expect(disableTwoFactorMutate).toHaveBeenCalledWith(
      {
        data: {
          currentPassword: "MySecretPassword1!",
          code: undefined,
        },
      },
      expect.anything(),
    );

    expect(toastMocks.success).toHaveBeenCalledWith("Two-step sign-in is off");
    expect(queryClientInvalidateQueries).toHaveBeenCalledWith({ queryKey: ["/api/users/me"] });
  });

  it("displays error inside dialog when turning off two-step sign-in fails", async () => {
    mockCurrentUser.twoFactorEnabled = true;

    disableTwoFactorMutate.mockImplementation((variables, callbacks) => {
      callbacks?.onError?.({
        response: {
          data: {
            message: "Current password or a valid authentication code is required",
          },
        },
      });
    });

    renderWithClient(<AccountSettingsPage />);

    fireEvent.click(screen.getByRole("button", { name: "Turn off" }));

    const dialog = screen.getByRole("dialog");
    const codeInput = within(dialog).getByLabelText("Code");
    fireEvent.change(codeInput, { target: { value: "999999" } });

    fireEvent.click(within(dialog).getByRole("button", { name: "Turn off" }));

    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "Current password or a valid authentication code is required",
    );
    expect(toastMocks.error).not.toHaveBeenCalled();
  });

  it("downloads personal data export on clicking Download", async () => {
    const sampleExport = {
      user: { id: 42, username: "melody_master" },
      playlists: [],
      history: [],
    };
    exportPersonalDataMock.mockResolvedValue(sampleExport);

    renderWithClient(<AccountSettingsPage />);

    const exportButton = screen.getByRole("button", { name: "Download" });
    await act(async () => {
      fireEvent.click(exportButton);
    });

    expect(exportPersonalDataMock).toHaveBeenCalled();
    expect(URL.createObjectURL).toHaveBeenCalled();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:export-url");
    expect(toastMocks.success).toHaveBeenCalledWith("Downloaded");
  });

  it("displays error when personal data export fails", async () => {
    exportPersonalDataMock.mockRejectedValue(new Error("Network export error"));

    renderWithClient(<AccountSettingsPage />);

    const exportButton = screen.getByRole("button", { name: "Download" });
    await act(async () => {
      fireEvent.click(exportButton);
    });

    expect(screen.getByRole("alert")).toHaveTextContent("Network export error");
    expect(toastMocks.error).toHaveBeenCalledWith("Network export error");
  });

  it("requires exact username typing to confirm account deletion", () => {
    renderWithClient(<AccountSettingsPage />);

    const initialDeleteButton = screen.getByRole("button", { name: "Delete account" });
    fireEvent.click(initialDeleteButton);

    const dialog = screen.getByRole("dialog");
    expect(screen.getByRole("heading", { name: "Delete account" })).toBeVisible();
    expect(
      within(dialog).getByText(/Removes your playlists, songs and game history for good\./),
    ).toBeVisible();

    const confirmActionButton = within(dialog).getByRole("button", { name: "Delete account" });
    expect(confirmActionButton).toBeDisabled();

    const confirmationInput = screen.getByLabelText("Confirm username to delete account");
    fireEvent.change(confirmationInput, { target: { value: "wrong_username" } });
    expect(confirmActionButton).toBeDisabled();
    expect(confirmationInput).toHaveAttribute("aria-invalid", "true");

    fireEvent.change(confirmationInput, { target: { value: mockCurrentUser.username } });
    expect(confirmActionButton).not.toBeDisabled();
    expect(confirmationInput).toHaveAttribute("aria-invalid", "false");
  });

  it("executes account deletion, clears session, and redirects to landing page on confirm", () => {
    deleteUserMutate.mockImplementation((variables, callbacks) => {
      callbacks?.onSuccess?.();
    });

    renderWithClient(<AccountSettingsPage />);

    const initialDeleteButton = screen.getByRole("button", { name: "Delete account" });
    fireEvent.click(initialDeleteButton);

    const dialog = screen.getByRole("dialog");
    const confirmationInput = screen.getByLabelText("Confirm username to delete account");
    fireEvent.change(confirmationInput, { target: { value: mockCurrentUser.username } });

    const confirmActionButton = within(dialog).getByRole("button", { name: "Delete account" });
    fireEvent.click(confirmActionButton);

    expect(deleteUserMutate).toHaveBeenCalled();
    expect(queryClientClear).toHaveBeenCalled();
    expect(toastMocks.success).toHaveBeenCalledWith("Account deleted");
    expect(routerPush).toHaveBeenCalledWith("/");
    expect(document.cookie).not.toContain("session_hint");
  });

  it("displays error inside dialog when account deletion fails", () => {
    deleteUserMutate.mockImplementation((variables, callbacks) => {
      callbacks?.onError?.({
        response: {
          data: {
            message: "Cannot delete account while host of active match",
          },
        },
      });
    });

    renderWithClient(<AccountSettingsPage />);

    const initialDeleteButton = screen.getByRole("button", { name: "Delete account" });
    fireEvent.click(initialDeleteButton);

    const dialog = screen.getByRole("dialog");
    const confirmationInput = screen.getByLabelText("Confirm username to delete account");
    fireEvent.change(confirmationInput, { target: { value: mockCurrentUser.username } });

    const confirmActionButton = within(dialog).getByRole("button", { name: "Delete account" });
    fireEvent.click(confirmActionButton);

    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "Cannot delete account while host of active match",
    );
    expect(toastMocks.error).not.toHaveBeenCalled();
    expect(routerPush).not.toHaveBeenCalled();
  });
});
