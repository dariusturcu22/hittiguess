import { Play } from "lucide-react";
import React from "react";

import { cn } from "@/lib/utils";

const MOSAIC_TILE_COUNT = 4;

// Zoom past baked-in YouTube thumbnail letterbox bars.
const THUMBNAIL_ZOOM_CLASSES = "scale-[1.6]";

interface PlaylistCoverMosaicProps {
  /** Up to 4 YouTube IDs in playlist order; empty slots render placeholders. */
  previewYoutubeIds: string[];
  /** A custom uploaded cover, shown instead of the mosaic while it loads. */
  customCoverUrl?: string;
  className?: string;
}

function thumbnailUrl(youtubeId: string): string {
  return `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`;
}

export function PlaylistCoverMosaic({ previewYoutubeIds, customCoverUrl, className }: PlaylistCoverMosaicProps) {
  const tiles = Array.from({ length: MOSAIC_TILE_COUNT }, (_, index) => previewYoutubeIds[index] ?? null);
  const [failedCustomCoverUrl, setFailedCustomCoverUrl] = React.useState<string | null>(null);
  const showCustomCover = Boolean(customCoverUrl) && failedCustomCoverUrl !== customCoverUrl;

  return (
    <div
      className={cn(
        "grid aspect-square h-auto w-full shrink-0 self-start grid-cols-[repeat(2,minmax(0,1fr))] grid-rows-[repeat(2,minmax(0,1fr))] gap-0.5 overflow-hidden rounded-2xl border-[3px] border-border-strong bg-border-strong shadow-lg",
        className,
      )}
    >
      {showCustomCover ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={customCoverUrl}
          alt=""
          onError={() => setFailedCustomCoverUrl(customCoverUrl ?? null)}
          className="col-span-2 row-span-2 size-full min-h-0 min-w-0 object-cover [image-rendering:pixelated]"
        />
      ) : (
        tiles.map((youtubeId, index) =>
          youtubeId ? (
            <div key={index} className="size-full min-h-0 min-w-0 overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={thumbnailUrl(youtubeId)}
                alt=""
                className={`size-full object-cover ${THUMBNAIL_ZOOM_CLASSES}`}
              />
            </div>
          ) : (
            <div key={index} className="flex min-h-0 min-w-0 items-center justify-center bg-secondary">
              <Play className="size-5 fill-muted-foreground/55 text-muted-foreground/55" />
            </div>
          ),
        )
      )}
    </div>
  );
}
