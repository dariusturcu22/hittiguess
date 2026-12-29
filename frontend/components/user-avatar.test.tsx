import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PlayerAvatar } from "@/components/gameplay/game-pieces";
import { UserAvatar } from "./user-avatar";

const GOOGLE_PICTURE = "https://lh3.googleusercontent.com/a/profile";
const UPLOADED_PICTURE = "/api/users/11/avatar?version=1";
const NEW_UPLOADED_PICTURE = "/api/users/11/avatar?version=2";

function pictureAddress(container: HTMLElement): string | null {
  return container.querySelector("img")?.getAttribute("src") ?? null;
}

describe("UserAvatar", () => {
  it("prefers the upload, then the Google picture, then the first letter", () => {
    const { container } = render(<UserAvatar user={{ username: "alex", uploadedPictureUrl: UPLOADED_PICTURE, imageUrl: GOOGLE_PICTURE }} />);
    expect(pictureAddress(container)).toMatch(/^https?:\/\/.+\/api\/users\/11\/avatar\?version=1$/);

    fireEvent.error(container.querySelector("img")!);
    expect(pictureAddress(container)).toBe(GOOGLE_PICTURE);

    fireEvent.error(container.querySelector("img")!);
    expect(pictureAddress(container)).toBeNull();
    expect(screen.getByText("A")).toBeVisible();
  });

  it("sends no referrer and draws the picture without a pixel effect", () => {
    const { container } = render(<UserAvatar user={{ username: "alex", imageUrl: GOOGLE_PICTURE }} />);
    expect(container.querySelector("img")).toHaveAttribute("referrerpolicy", "no-referrer");
    expect(container.innerHTML).not.toContain("pixelated");
  });

  it("tries a new upload after an old one failed", () => {
    const view = render(<UserAvatar user={{ username: "alex", uploadedPictureUrl: UPLOADED_PICTURE }} />);
    fireEvent.error(view.container.querySelector("img")!);
    view.rerender(<UserAvatar user={{ username: "alex", uploadedPictureUrl: NEW_UPLOADED_PICTURE }} />);
    expect(pictureAddress(view.container)).toContain(NEW_UPLOADED_PICTURE);
  });

  it("refuses an address that is not a web address", () => {
    const { container } = render(<UserAvatar user={{ username: "alex", imageUrl: "javascript:alert(1)" }} />);
    expect(pictureAddress(container)).toBeNull();
  });
});

describe("PlayerAvatar", () => {
  it("shows the picture of a player and falls back to the letter", () => {
    const { container } = render(<PlayerAvatar name="Ben" avatarUrl={UPLOADED_PICTURE} colorIndex={0} />);
    expect(pictureAddress(container)).toContain(UPLOADED_PICTURE);
    fireEvent.error(container.querySelector("img")!);
    expect(pictureAddress(container)).toBeNull();
    expect(container).toHaveTextContent("B");
  });
});
