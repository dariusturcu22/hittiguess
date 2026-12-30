import type { CSSProperties } from "react";

import { readableCardColor, withoutRetiredCardColor } from "@/lib/card-color";
import { HIDDEN_CARD_MARK, SONG_CARD_MARK_RATIO, SONG_CARD_TEXT_COLOR, SONG_CARD_TEXT_RATIO, SONG_CARD_YEAR_RATIO } from "@/lib/song-card-design";
import { FitText } from "./fit-text";

export const CARD_TEXT_COLOR = SONG_CARD_TEXT_COLOR;
const DEFAULT_CARD_COLOR = "#cba6f7";

export const CARD_SIZE_VARIABLE = "--card-size";
const CARD_SIZE_VALUE = "var(--card-size,168px)";
export const CARD_SIZE_CLASSES = "size-[var(--card-size,168px)]";

export const CARD_SHAPE_CLASSES = "shrink-0 rounded-[22px] border-[5px] shadow-[6px_6px_0_var(--shadow-color)]";
const CARD_FRAME_CLASSES = `${CARD_SHAPE_CLASSES} ${CARD_SIZE_CLASSES}`;
// Equal boxes above and below the year, so the year stays at the exact center.
const TEXT_BOX_CLASSES = "absolute inset-x-[6%] h-[29%] text-balance";

function fontSizeFor(ratio: number): string {
  return `calc(${CARD_SIZE_VALUE} * ${ratio})`;
}

export function cardColor(color: string | undefined): string {
  if (!color) return DEFAULT_CARD_COLOR;
  return readableCardColor(withoutRetiredCardColor(color.startsWith("#") ? color : `#${color}`));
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
  const textStyle = { fontSize: fontSizeFor(SONG_CARD_TEXT_RATIO) };
  return <article style={{ background: cardColor(color), color: CARD_TEXT_COLOR, ...style }} className={`relative overflow-hidden border-background text-center leading-[1.15] ${CARD_FRAME_CLASSES} ${className}`}>
    <FitText text={artist || "Unknown artist"} style={textStyle} className={`${TEXT_BOX_CLASSES} top-[4%] font-bold uppercase`} />
    <strong className="absolute inset-x-0 top-1/2 -translate-y-1/2 font-display font-normal leading-none" style={{ fontSize: fontSizeFor(SONG_CARD_YEAR_RATIO) }}>{year ?? HIDDEN_CARD_MARK}</strong>
    <FitText text={title || "Untitled"} style={textStyle} className={`${TEXT_BOX_CLASSES} bottom-[4%] font-medium`} />
  </article>;
}

interface QuestionCardProps {
  className?: string;
  label?: string;
  mark?: string;
  // Fills the card like a song card. Without it the card looks hidden.
  color?: string;
}

export function QuestionCard({ className = "", label = "Locked card", mark = HIDDEN_CARD_MARK, color }: QuestionCardProps) {
  const surfaceClasses = color ? "border-background" : "border-border bg-card text-primary";
  const surfaceStyle = color ? { background: cardColor(color), color: CARD_TEXT_COLOR } : undefined;
  return <div className={`flex items-center justify-center font-display leading-none ${surfaceClasses} ${CARD_FRAME_CLASSES} ${className}`} style={{ fontSize: fontSizeFor(SONG_CARD_MARK_RATIO), ...surfaceStyle }} role="img" aria-label={label}>{mark}</div>;
}
