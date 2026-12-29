import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PlayerAvatar } from "@/components/gameplay/game-pieces";
import { ResultAvatar } from "@/components/results/result-avatar";
import { UserAvatar } from "@/components/user-avatar";
import { resolvePictureUrl } from "@/lib/picture-url";
import { READY_MADE_PICTURES, readyMadeArtworkPath, readyMadeAvatar } from "./ready-made-pictures";

const PUBLIC_DIRECTORY = path.resolve(__dirname, "../public");
const PICTURE_COUNT = 20;
const FOX_AVATAR = "guest-picture:fox";
const FOX_ARTWORK = "/pictures/fox.svg";

function shownPicture(container: HTMLElement) {
  return container.querySelector("img")?.getAttribute("src");
}

describe("ready-made pictures", () => {
  it("has one artwork for each of the 20 pictures and no spare file", () => {
    expect(new Set(READY_MADE_PICTURES.map((picture) => picture.id)).size).toBe(PICTURE_COUNT);
    for (const picture of READY_MADE_PICTURES) {
      expect(existsSync(path.join(PUBLIC_DIRECTORY, readyMadeArtworkPath(picture.id)))).toBe(true);
    }
    expect(readdirSync(path.join(PUBLIC_DIRECTORY, "pictures"))).toHaveLength(PICTURE_COUNT);
  });

  it("turns a stored avatar into the address of its artwork", () => {
    expect(readyMadeAvatar("fox")).toBe(FOX_AVATAR);
    expect(resolvePictureUrl(FOX_AVATAR)).toBe(FOX_ARTWORK);
  });

  it("shows no image for a picture this site does not have", () => {
    expect(resolvePictureUrl("guest-picture:dragon")).toBeNull();
    expect(resolvePictureUrl("guest-picture:../secret")).toBeNull();
  });

  it("shows the artwork in the game and in the results", () => {
    const game = render(<PlayerAvatar name="Ana" avatarUrl={FOX_AVATAR} colorIndex={0} />);
    expect(shownPicture(game.container)).toBe(FOX_ARTWORK);

    const results = render(<ResultAvatar row={{ name: "Ana", avatarUrl: FOX_AVATAR, colorIndex: 0 } as Parameters<typeof ResultAvatar>[0]["row"]} />);
    expect(shownPicture(results.container)).toBe(FOX_ARTWORK);
  });

  it("shows the picture an account chose, not the one it only keeps", () => {
    const { container } = render(
      <UserAvatar user={{ username: "alex", pictureUrl: FOX_AVATAR, uploadedPictureUrl: "/api/users/11/avatar?version=1", readyMadePicture: "fox" }} />,
    );
    expect(shownPicture(container)).toBe(FOX_ARTWORK);
  });

  it("shows the upload when the server does not send a chosen picture yet", () => {
    const { container } = render(<UserAvatar user={{ username: "alex", uploadedPictureUrl: "/api/users/11/avatar?version=1" }} />);
    expect(shownPicture(container)).toContain("/api/users/11/avatar?version=1");
  });
});
