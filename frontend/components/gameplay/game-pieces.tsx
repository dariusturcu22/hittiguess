import type { CSSProperties, KeyboardEvent, PointerEvent } from "react";

import { PictureWithFallback } from "@/components/user-avatar";
import type { AudioLevelsSource } from "@/hooks/use-audio-levels";
import { Waveform } from "@/components/waveform";
import { CARD_SIZE_CLASSES } from "./song-card";

// The share of the card side that the sound bars fill, equal at every card size.
const WAVEFORM_CARD_CLASSES = "h-[52%] w-auto text-green";
const AVATAR_COLORS = [
  { backgroundColorClass: "bg-green", foregroundColorClass: "text-green-foreground" },
  { backgroundColorClass: "bg-blue", foregroundColorClass: "text-blue-foreground" },
  { backgroundColorClass: "bg-warning", foregroundColorClass: "text-warning-foreground" },
  { backgroundColorClass: "bg-pink", foregroundColorClass: "text-pink-foreground" },
  { backgroundColorClass: "bg-accent", foregroundColorClass: "text-accent-foreground" },
  { backgroundColorClass: "bg-teal", foregroundColorClass: "text-teal-foreground" },
  { backgroundColorClass: "bg-primary", foregroundColorClass: "text-primary-foreground" },
  { backgroundColorClass: "bg-destructive", foregroundColorClass: "text-destructive-foreground" },
];
const TOKEN_PILE_MAXIMUM_COINS = 4;
const TOKEN_PILE_COIN_STEP_PIXELS = 8;
const TOKEN_PILE_BASE_WIDTH_PIXELS = 52;
const TOKEN_PILE_COIN_PLACEMENTS = [{ top: 4, rotation: 7 }, { top: 0, rotation: -9 }, { top: 4, rotation: 4 }, { top: 0, rotation: -5 }];

const SMALL_CARD_SIZE_CLASSES = "size-[calc(var(--card-size,168px)*0.76)]";
export const HIDDEN_CARD_SIZE_VARIABLE = "--hidden-card-size";
export const HIDDEN_CARD_SIZE_CLASSES = "size-[var(--hidden-card-size,112px)]";

interface MysteryCardProps {
  levelsSource?: AudioLevelsSource;
  size?: "small" | "hidden" | "timeline";
  label?: string;
  isInteractive?: boolean;
  className?: string;
  style?: CSSProperties;
  onPointerDown?: (event: PointerEvent<HTMLElement>) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void;
}

export function MysteryCard({ levelsSource, size = "timeline", label, isInteractive = false, className = "", style, onPointerDown, onKeyDown }: MysteryCardProps) {
  const sizeClasses = size === "hidden" ? `${HIDDEN_CARD_SIZE_CLASSES} rounded-[22px]` : size === "small" ? `${SMALL_CARD_SIZE_CLASSES} rounded-[20px]` : `${CARD_SIZE_CLASSES} rounded-[22px]`;
  const content = <Waveform levelsSource={levelsSource} className={WAVEFORM_CARD_CLASSES} />;
  const classes = `flex shrink-0 items-center justify-center border-[5px] border-border bg-card shadow-[5px_5px_0_var(--shadow-color)] ${sizeClasses} ${className}`;
  if (!isInteractive) return <div className={classes} style={style} aria-hidden="true">{content}</div>;
  return <button type="button" aria-label={label} onPointerDown={onPointerDown} onKeyDown={onKeyDown} className={`${classes} cursor-grab touch-none select-none active:cursor-grabbing focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring`}>{content}</button>;
}

export function Coin({ size = "medium", className = "", style }: { size?: "small" | "medium" | "large"; className?: string; style?: CSSProperties }) {
  const sizeClasses = size === "small" ? "size-11 text-[15px] border-4" : size === "large" ? "size-[52px] text-[17px] border-4" : "size-[46px] text-base border-[3px]";
  return <div style={style} className={`flex items-center justify-center rounded-full border-foreground bg-peach font-display text-white shadow-[3px_3px_0_var(--shadow-color)] dark:border-background dark:bg-warning dark:text-[#1e1e2e] ${sizeClasses} ${className}`} aria-hidden="true">$</div>;
}

export function avatarColorClass(colorIndex: number): string {
  return AVATAR_COLORS[colorIndex % AVATAR_COLORS.length].backgroundColorClass;
}

export function avatarForegroundColorClass(colorIndex: number): string {
  return AVATAR_COLORS[colorIndex % AVATAR_COLORS.length].foregroundColorClass;
}

export function PlayerAvatar({ name, avatarUrl, colorIndex, className = "size-8 text-xs" }: { name?: string; avatarUrl?: string; colorIndex: number; className?: string }) {
  const backgroundColorClass = avatarColorClass(colorIndex);
  const foregroundColorClass = avatarForegroundColorClass(colorIndex);
  return <div className={`flex shrink-0 items-center justify-center rounded-full font-display ${foregroundColorClass} ${backgroundColorClass} ${className}`} aria-hidden="true"><PictureWithFallback pictureUrls={[avatarUrl]} fallback={name?.charAt(0).toUpperCase() ?? "?"} /></div>;
}

interface TokenPileProps {
  tokenCount: number;
  label: string;
  isDimmed?: boolean;
  earnedTokenRoundId?: number;
  // Set for one coin that shows the number, where a pile has no room or is hard to count.
  countedSize?: "small" | "medium";
}

function CountedCoin({ tokenCount, size }: { tokenCount: number; size: "small" | "medium" }) {
  const isSmall = size === "small";
  return <div className={`relative flex items-center justify-center ${isSmall ? "size-10" : "ml-1.5 size-11"}`} aria-hidden="true">
    {tokenCount > 1 && !isSmall ? <span className="absolute -left-1.5 top-0.5 size-10 rounded-full bg-warning brightness-90" /> : null}
    <span className={`relative flex size-full items-center justify-center rounded-full border-[3px] font-display text-[17px] leading-none ${tokenCount > 0 ? "border-background bg-warning text-warning-foreground shadow-[3px_3px_0_var(--shadow-color)]" : "border-dashed border-muted-foreground/60 text-muted-foreground"}`}>{tokenCount}</span>
  </div>;
}

export function TokenPile({ tokenCount, label, isDimmed = false, earnedTokenRoundId, countedSize }: TokenPileProps) {
  const visibleCoins = Math.min(tokenCount, TOKEN_PILE_MAXIMUM_COINS);
  const pileWidthPixels = TOKEN_PILE_BASE_WIDTH_PIXELS + Math.max(0, visibleCoins - 2) * TOKEN_PILE_COIN_STEP_PIXELS;
  const earnedCoin = earnedTokenRoundId !== undefined ? <Coin key={earnedTokenRoundId} size="medium" className="token-earned-drop absolute left-1 top-1 z-10" /> : null;
  if (countedSize) return <div className={`relative transition-opacity ${isDimmed ? "opacity-50" : ""}`} role="img" aria-label={`${label}: ${tokenCount}`}>
    {earnedCoin}
    <CountedCoin tokenCount={tokenCount} size={countedSize} />
  </div>;
  return <div className={`inline-flex items-center gap-2.5 transition-opacity ${isDimmed ? "opacity-50" : ""}`} aria-label={`${label}: ${tokenCount}`}>
    <div className="relative h-[52px] shrink-0" style={{ width: pileWidthPixels }}>
      {earnedCoin}
      {visibleCoins === 0 ? <div className="absolute left-1 top-1 size-11 rounded-full border-2 border-dashed border-muted-foreground/60" /> : null}
      {TOKEN_PILE_COIN_PLACEMENTS.slice(0, visibleCoins).map((placement, coinIndex) => <Coin key={coinIndex} size="medium" className="absolute" style={{ left: coinIndex * TOKEN_PILE_COIN_STEP_PIXELS, top: placement.top, transform: `rotate(${placement.rotation}deg)` }} />)}
    </div>
    {isDimmed ? <span className="text-[11px] font-bold uppercase tracking-[2px] text-muted-foreground">{label}</span> : <span className="sr-only">{label}</span>}
  </div>;
}
