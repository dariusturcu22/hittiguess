import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ResultAvatar } from "@/app/(app)/sessions/[sessionId]/results/result-avatar";
import { PlayerAvatar } from "@/components/gameplay/game-pieces";
import { GUEST_PICTURES, guestPictureEmoji } from "./guest-pictures";

const FOX_AVATAR = "guest-picture:fox";
const FOX_EMOJI = "\u{1F98A}";

describe("guest pictures", () => {
  it("reads every ready-made picture from the avatar field", () => {
    for (const picture of GUEST_PICTURES) expect(guestPictureEmoji(`guest-picture:${picture.id}`)).toBe(picture.emoji);
  });

  it("leaves image addresses and unknown pictures alone", () => {
    expect(guestPictureEmoji("https://example.googleusercontent.com/photo")).toBeNull();
    expect(guestPictureEmoji("guest-picture:dragon")).toBeNull();
    expect(guestPictureEmoji(undefined)).toBeNull();
  });

  it("shows the picture on a player's game avatar", () => {
    const { container } = render(<PlayerAvatar name="Ana" avatarUrl={FOX_AVATAR} colorIndex={0} />);

    expect(container).toHaveTextContent(FOX_EMOJI);
  });

  it("shows the picture on a results avatar without loading it as an image", () => {
    render(<ResultAvatar row={{ name: "Ana", avatarUrl: FOX_AVATAR, colorIndex: 0 } as Parameters<typeof ResultAvatar>[0]["row"]} />);

    expect(screen.getByText(FOX_EMOJI)).toBeInTheDocument();
    expect(document.querySelector("img")).toBeNull();
  });
});
