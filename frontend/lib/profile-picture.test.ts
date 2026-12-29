import { afterEach, describe, expect, it, vi } from "vitest";

import { PROFILE_PICTURE_SIZE_PIXELS, PROFILE_PICTURE_TYPE, prepareProfilePicture } from "./profile-picture";

const PHOTO_WIDTH = 4000;
const PHOTO_HEIGHT = 3000;
const SMALL_WIDTH = 200;
const SMALL_HEIGHT = 300;

function stubBrowser(width: number, height: number, isReadable = true) {
  const context = { imageSmoothingEnabled: false, imageSmoothingQuality: "low", fillStyle: "", fillRect: vi.fn(), drawImage: vi.fn() };
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => context,
    toBlob: vi.fn((callback: (picture: Blob) => void, type: string) => callback(new Blob(["picture"], { type }))),
  };
  class FakeImage {
    naturalWidth = width;
    naturalHeight = height;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(_sourceUrl: string) {
      queueMicrotask(() => (isReadable ? this.onload?.() : this.onerror?.()));
    }
  }
  const revokeObjectURL = vi.fn();
  vi.stubGlobal("Image", FakeImage);
  vi.stubGlobal("URL", { createObjectURL: () => "blob:source", revokeObjectURL });
  vi.spyOn(document, "createElement").mockReturnValue(canvas as unknown as HTMLElement);
  return { context, canvas, revokeObjectURL };
}

const photo = new File(["photo"], "photo.jpg", { type: "image/jpeg" });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("prepareProfilePicture", () => {
  it("crops the centre square of a photo and draws it smoothly at the picture size", async () => {
    const { context, canvas, revokeObjectURL } = stubBrowser(PHOTO_WIDTH, PHOTO_HEIGHT);

    const picture = await prepareProfilePicture(photo);

    expect(picture.type).toBe(PROFILE_PICTURE_TYPE);
    expect([canvas.width, canvas.height]).toEqual([PROFILE_PICTURE_SIZE_PIXELS, PROFILE_PICTURE_SIZE_PIXELS]);
    expect(context.imageSmoothingEnabled).toBe(true);
    expect(context.imageSmoothingQuality).toBe("high");
    expect(context.drawImage).toHaveBeenCalledWith(
      expect.anything(),
      (PHOTO_WIDTH - PHOTO_HEIGHT) / 2, 0, PHOTO_HEIGHT, PHOTO_HEIGHT,
      0, 0, PROFILE_PICTURE_SIZE_PIXELS, PROFILE_PICTURE_SIZE_PIXELS,
    );
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:source");
  });

  it("does not enlarge a small picture", async () => {
    const { canvas } = stubBrowser(SMALL_WIDTH, SMALL_HEIGHT);
    await prepareProfilePicture(photo);
    expect(canvas.width).toBe(SMALL_WIDTH);
  });

  it("rejects a file that is not a picture", async () => {
    stubBrowser(0, 0, false);
    await expect(prepareProfilePicture(photo)).rejects.toThrow("File is not a readable image");
  });
});
