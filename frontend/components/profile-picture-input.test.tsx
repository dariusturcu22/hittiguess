import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { UserAvatar } from "@/components/user-avatar";
import { useGetCurrentUser } from "@/hooks/generated/user-management/user-management";
import { useProfilePictureUpload } from "@/hooks/use-profile-picture-upload";
import { ProfilePictureInput } from "./profile-picture-input";

const mocks = vi.hoisted(() => ({
  request: vi.fn(),
  toastError: vi.fn(),
  prepareProfilePicture: vi.fn(),
}));

vi.mock("@/lib/axios-instance", () => ({ customInstance: mocks.request }));
vi.mock("sonner", () => ({ toast: { error: mocks.toastError } }));
vi.mock("@/lib/profile-picture", () => ({ prepareProfilePicture: mocks.prepareProfilePicture }));

let uploadCount = 0;

function AccountPictures() {
  const { data: user } = useGetCurrentUser();
  const pictureUpload = useProfilePictureUpload();
  return (
    <>
      <UserAvatar user={user} />
      <UserAvatar user={user} />
      <ProfilePictureInput label="Change picture" pictureUpload={pictureUpload}>Change</ProfilePictureInput>
    </>
  );
}

function renderPictures() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AccountPictures />
    </QueryClientProvider>,
  );
}

function choosePicture(container: HTMLElement) {
  fireEvent.change(container.querySelector('input[type="file"]')!, {
    target: { files: [new File(["photo"], "photo.jpg", { type: "image/jpeg" })] },
  });
}

function pictureAddresses(container: HTMLElement): (string | null)[] {
  return [...container.querySelectorAll("img")].map((image) => image.getAttribute("src"));
}

beforeEach(() => {
  uploadCount = 0;
  mocks.toastError.mockReset();
  mocks.prepareProfilePicture.mockReset();
  mocks.prepareProfilePicture.mockResolvedValue(new Blob(["picture"], { type: "image/jpeg" }));
  mocks.request.mockReset();
  mocks.request.mockImplementation(async ({ method }: { method: string }) => {
    if (method === "PUT") {
      uploadCount += 1;
      return undefined;
    }
    return { id: 11, username: "alex", uploadedPictureUrl: `/api/users/11/avatar?version=${uploadCount}` };
  });
});

describe("ProfilePictureInput", () => {
  it("shows a new upload in every place", async () => {
    const { container } = renderPictures();
    await waitFor(() => expect(pictureAddresses(container)).toHaveLength(2));

    choosePicture(container);

    await waitFor(() => expect(pictureAddresses(container)).toEqual([
      expect.stringContaining("version=1"),
      expect.stringContaining("version=1"),
    ]));
  });

  it("reports a file that is not a picture and uploads nothing", async () => {
    mocks.prepareProfilePicture.mockRejectedValue(new Error("File is not a readable image"));
    const { container } = renderPictures();
    choosePicture(container);
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("File is not a readable image"));
    expect(uploadCount).toBe(0);
  });

  it("reports a refused upload", async () => {
    const { container } = renderPictures();
    mocks.request.mockRejectedValue({ response: { data: { message: "Too many uploads" } } });
    choosePicture(container);
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("Too many uploads"));
  });
});
