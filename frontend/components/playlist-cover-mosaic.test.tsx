import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PlaylistCoverMosaic } from "./playlist-cover-mosaic";

describe("PlaylistCoverMosaic", () => {
  it("fills tiles progressively with thumbnails then placeholders", () => {
    render(<PlaylistCoverMosaic previewYoutubeIds={["abc12345678", "def12345678"]} />);

    const thumbnails = screen.getAllByRole("presentation", { hidden: true });
    expect(thumbnails).toHaveLength(2);
    expect(thumbnails[0]).toHaveAttribute(
      "src",
      "https://i.ytimg.com/vi/abc12345678/hqdefault.jpg",
    );
    expect(thumbnails[0]).toHaveClass("object-cover");
  });

  it("over-zooms thumbnails past baked-in letterbox bars", () => {
    render(<PlaylistCoverMosaic previewYoutubeIds={["abc12345678", "def12345678"]} />);

    for (const thumbnail of screen.getAllByRole("presentation", { hidden: true })) {
      expect(thumbnail).toHaveClass("scale-[1.6]");
    }
  });

  it("leaves a custom cover unscaled", () => {
    const { container } = render(
      <PlaylistCoverMosaic previewYoutubeIds={[]} customCoverUrl="https://example.com/cover.png" />,
    );

    expect(container.querySelector("img")).not.toHaveClass("scale-[1.6]");
  });

  it("renders four placeholders when the playlist is empty", () => {
    const { container } = render(<PlaylistCoverMosaic previewYoutubeIds={[]} />);

    expect(container.querySelectorAll("img")).toHaveLength(0);
    expect(container.firstElementChild?.children).toHaveLength(4);
  });

  it("caps the mosaic at four thumbnails", () => {
    const { container } = render(
      <PlaylistCoverMosaic
        previewYoutubeIds={["a", "b", "c", "d", "e"]}
      />,
    );

    expect(container.querySelectorAll("img")).toHaveLength(4);
  });

  it("stays square in a grid and in a stretching row", () => {
    const { container } = render(<PlaylistCoverMosaic previewYoutubeIds={["abc12345678"]} />);

    const mosaic = container.firstElementChild;
    expect(mosaic).toHaveClass("aspect-square", "h-auto", "self-start");
    expect(mosaic).toHaveClass("grid-cols-[repeat(2,minmax(0,1fr))]", "grid-rows-[repeat(2,minmax(0,1fr))]");
    for (const tile of mosaic?.children ?? []) expect(tile).toHaveClass("min-h-0", "min-w-0");
  });

  it("falls back to the mosaic when the custom cover fails and retries a new cover URL", () => {
    const { container, rerender } = render(
      <PlaylistCoverMosaic previewYoutubeIds={[]} customCoverUrl="https://example.com/broken.png" />,
    );

    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelectorAll("img")).toHaveLength(0);

    rerender(
      <PlaylistCoverMosaic previewYoutubeIds={[]} customCoverUrl="https://example.com/working.png" />,
    );
    expect(container.querySelector("img")).toHaveAttribute("src", "https://example.com/working.png");
  });
});
