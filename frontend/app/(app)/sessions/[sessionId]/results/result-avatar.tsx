"use client";

import { useState, type CSSProperties } from "react";

import { avatarColorClass, avatarForegroundColorClass } from "@/components/gameplay/game-pieces";
import { guestPictureEmoji } from "@/lib/guest-pictures";
import type { ResultRow } from "./results-model";

export function ResultAvatar({ row, className = "", style }: { row: ResultRow; className?: string; style?: CSSProperties }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const pictureEmoji = guestPictureEmoji(row.avatarUrl);
  const imageUrl = !pictureEmoji && row.avatarUrl && row.avatarUrl !== failedUrl ? row.avatarUrl : null;
  const colorClass = avatarColorClass(row.colorIndex);

  return (
    <span
      aria-hidden="true"
      data-result-avatar=""
      className={`relative flex shrink-0 items-center justify-center rounded-full font-display leading-none ${colorClass} ${avatarForegroundColorClass(row.colorIndex)} ${className}`}
      style={style}
    >
      {pictureEmoji ?? row.name.charAt(0).toUpperCase()}
      {imageUrl ? (
        <span className={`absolute inset-0 rounded-full p-[3px] ${colorClass}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imageUrl} alt="" onError={() => setFailedUrl(imageUrl)} className="size-full rounded-full object-cover" />
        </span>
      ) : null}
    </span>
  );
}
