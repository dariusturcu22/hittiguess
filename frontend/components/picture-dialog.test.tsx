import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ProfilePictureEditor } from "@/components/profile-picture-editor";
import type { AccountPicture } from "@/components/user-avatar";

const mocks = vi.hoisted(() => ({ request: vi.fn(), toastError: vi.fn() }));

vi.mock("@/lib/axios-instance", () => ({ customInstance: mocks.request }));
vi.mock("@/lib/profile-picture", () => ({ prepareProfilePicture: async () => new Blob(["picture"], { type: "image/jpeg" }) }));
vi.mock("sonner", () => ({ toast: { error: mocks.toastError } }));

const PICTURE_COUNT = 20;
const ACCOUNT: AccountPicture = {
  username: "alex",
  pictureUrl: "guest-picture:fox",
  pictureSource: "READY_MADE",
  readyMadePicture: "fox",
};
const ACCOUNT_WITH_EVERY_PICTURE: AccountPicture = {
  ...ACCOUNT,
  pictureUrl: "/api/users/11/avatar?version=1",
  pictureSource: "UPLOADED",
  uploadedPictureUrl: "/api/users/11/avatar?version=1",
  imageUrl: "https://lh3.googleusercontent.com/a/profile",
};

function openDialog(user: AccountPicture) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ProfilePictureEditor user={user} />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Change picture" }));
}

function sentRequests() {
  return mocks.request.mock.calls.map(([request]) => ({ url: request.url, method: request.method, data: request.data }));
}

beforeEach(() => {
  mocks.request.mockReset();
  mocks.request.mockResolvedValue(undefined);
  mocks.toastError.mockReset();
});

describe("PictureDialog", () => {
  it("offers the 20 characters and marks the one in use", () => {
    openDialog(ACCOUNT);

    const characters = screen.getByRole("group", { name: "Or pick a character" });
    expect(characters.querySelectorAll("button")).toHaveLength(PICTURE_COUNT);
    expect(screen.getByRole("button", { name: "Fox" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Shark" })).toHaveAttribute("aria-pressed", "false");
  });

  it("offers no change to a guest", () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ProfilePictureEditor user={{ ...ACCOUNT, provider: "GUEST" }} />
      </QueryClientProvider>,
    );

    expect(screen.queryByRole("button", { name: "Change picture" })).not.toBeInTheDocument();
  });

  it("offers only the pictures the account has", () => {
    openDialog(ACCOUNT);

    expect(screen.queryByRole("button", { name: "Your photo" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Google picture" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete photo" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Upload a photo" })).toBeEnabled();
  });

  it.each([
    ["Shark", { source: "READY_MADE", readyMadePicture: "shark" }],
    ["Google picture", { source: "PROVIDER" }],
    ["Your photo", { source: "UPLOADED" }],
  ])("saves the choice of %s", async (name, choice) => {
    openDialog(ACCOUNT_WITH_EVERY_PICTURE);
    fireEvent.click(screen.getByRole("button", { name }));

    await waitFor(() => expect(sentRequests()).toContainEqual({ url: "/api/users/me/picture", method: "PUT", data: choice }));
  });

  it("deletes the photo", async () => {
    openDialog(ACCOUNT_WITH_EVERY_PICTURE);
    fireEvent.click(screen.getByRole("button", { name: "Delete photo" }));

    await waitFor(() => expect(sentRequests()).toContainEqual(expect.objectContaining({ url: "/api/users/me/avatar", method: "DELETE" })));
  });

  it("allows no other choice while a photo uploads", async () => {
    let finishUpload: (value?: unknown) => void = () => {};
    mocks.request.mockImplementation(() => new Promise((resolve) => { finishUpload = resolve; }));
    openDialog(ACCOUNT_WITH_EVERY_PICTURE);

    fireEvent.change(document.querySelector('input[type="file"]')!, {
      target: { files: [new File(["photo"], "photo.jpg", { type: "image/jpeg" })] },
    });
    await waitFor(() => expect(sentRequests()).toHaveLength(1));
    for (const name of ["Shark", "Google picture", "Delete photo", "Upload a photo"]) {
      expect(screen.getByRole("button", { name })).toBeDisabled();
    }

    finishUpload();
    await waitFor(() => expect(screen.getByRole("button", { name: "Shark" })).toBeEnabled());
  });

  it("keeps the current picture and reports a choice that was not saved", async () => {
    mocks.request.mockRejectedValue(new Error("offline"));
    openDialog(ACCOUNT);
    fireEvent.click(screen.getByRole("button", { name: "Shark" }));

    await waitFor(() => expect(mocks.toastError).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "Fox" })).toHaveAttribute("aria-pressed", "true");
  });
});
