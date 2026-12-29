"use client";

import { useState, type CSSProperties } from "react";

import { avatarColorClass, avatarForegroundColorClass } from "@/components/gameplay/game-pieces";
import { guestPictureEmoji } from "@/lib/guest-pictures";
import { resolvePictureUrl } from "@/lib/picture-url";
import type { ResultRow } from "./results-model";

interface ResultAvatarProps {
  row: Pick<ResultRow, "name" | "avatarUrl" | "colorIndex">;
  /** Replaces the player colors, for a screen that has its own. */
  colorClassName?: string;
  className?: string;
  style?: CSSProperties;
}

export function ResultAvatar({ row, colorClassName, className = "", style }: ResultAvatarProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const pictureEmoji = guestPictureEmoji(row.avatarUrl);
  const pictureUrl = resolvePictureUrl(row.avatarUrl);
  const imageUrl = pictureUrl !== failedUrl ? pictureUrl : null;
  const colorClass = colorClassName ?? `${avatarColorClass(row.colorIndex)} ${avatarForegroundColorClass(row.colorIndex)}`;

  return (
    <span
      aria-hidden="true"
      data-result-avatar=""
      className={`relative flex shrink-0 items-center justify-center rounded-full font-display leading-none ${colorClass} ${className}`}
      style={style}
    >
      {pictureEmoji ?? row.name.charAt(0).toUpperCase()}
      {imageUrl ? (
        <span className={`absolute inset-0 rounded-full p-[3px] ${colorClass}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imageUrl} alt="" referrerPolicy="no-referrer" onError={() => setFailedUrl(imageUrl)} className="size-full rounded-full object-cover" />
        </span>
      ) : null}
    </span>
  );
}
