import type { CSSProperties } from "react";

import { readableCardColor } from "@/lib/card-color";
import { FitText } from "./fit-text";

export const CARD_TEXT_COLOR = "#1e1e2e";
const DEFAULT_CARD_COLOR = "#cba6f7";

export const CARD_SIZE_VARIABLE = "--card-size";
const CARD_SIZE_VALUE = "var(--card-size,168px)";
export const CARD_SIZE_CLASSES = "size-[var(--card-size,168px)]";

// Text sizes as fractions of the card side.
const YEAR_FONT_SIZE_RATIO = 0.25;
const TEXT_FONT_SIZE_RATIO = 0.078;
const LOCKED_MARK_FONT_SIZE_RATIO = 0.36;

const CARD_FRAME_CLASSES = `shrink-0 rounded-[22px] border-[5px] shadow-[6px_6px_0_var(--shadow-color)] ${CARD_SIZE_CLASSES}`;
// Equal boxes above and below the year, so the year stays at the exact center.
const TEXT_BOX_CLASSES = "absolute inset-x-[6%] h-[29%] text-balance";

function fontSizeFor(ratio: number): string {
  return `calc(${CARD_SIZE_VALUE} * ${ratio})`;
}

export function cardColor(color: string | undefined): string {
  if (!color) return DEFAULT_CARD_COLOR;
  return readableCardColor(color.startsWith("#") ? color : `#${color}`);
}

interface SongCardProps {
  artist?: string;
  title?: string;
  year?: number | string;
  color?: string;
  className?: string;
  style?: CSSProperties;
}

export function SongCard({ artist, title, year, color, className = "", style }: SongCardProps) {
  const textStyle = { fontSize: fontSizeFor(TEXT_FONT_SIZE_RATIO) };
  return <article style={{ background: cardColor(color), color: CARD_TEXT_COLOR, ...style }} className={`relative overflow-hidden border-background text-center leading-[1.15] ${CARD_FRAME_CLASSES} ${className}`}>
    <FitText text={artist || "Unknown artist"} style={textStyle} className={`${TEXT_BOX_CLASSES} top-[4%] font-bold uppercase`} />
    <strong className="absolute inset-x-0 top-1/2 -translate-y-1/2 font-display font-normal leading-none" style={{ fontSize: fontSizeFor(YEAR_FONT_SIZE_RATIO) }}>{year ?? "?"}</strong>
    <FitText text={title || "Untitled"} style={textStyle} className={`${TEXT_BOX_CLASSES} bottom-[4%] font-medium`} />
  </article>;
}

export function QuestionCard({ className = "", label = "Locked card" }: { className?: string; label?: string }) {
  return <div className={`flex items-center justify-center border-border bg-card font-display leading-none text-primary ${CARD_FRAME_CLASSES} ${className}`} style={{ fontSize: fontSizeFor(LOCKED_MARK_FONT_SIZE_RATIO) }} role="img" aria-label={label}>?</div>;
}
