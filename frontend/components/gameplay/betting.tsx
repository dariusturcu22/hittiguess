import { useState, type CSSProperties } from "react";

import { fractionRemaining, secondsUntil } from "@/lib/gameplay-round";
import { formatClock } from "@/lib/format-clock";
import { Coin, PlayerAvatar } from "./game-pieces";

export type PhaseTimerTone = "locked" | "betting";

const TIMER_TEXT_CLASSES: Record<PhaseTimerTone, string> = { locked: "text-peach-ink", betting: "text-destructive" };
const TIMER_BAR_CLASSES: Record<PhaseTimerTone, string> = { locked: "bg-peach", betting: "bg-destructive" };

interface PhaseTimerProps {
  deadline: string | undefined;
  totalMilliseconds: number;
  now: number;
  tone: PhaseTimerTone;
  label: string;
  isReducedMotion?: boolean;
}

// A large clock over a draining bar. The key of the caller restarts it for each deadline.
export function PhaseTimer({ deadline, totalMilliseconds, now, tone, label, isReducedMotion = false }: PhaseTimerProps) {
  const secondsLeft = secondsUntil(deadline, now);
  const remainingFraction = fractionRemaining(deadline, totalMilliseconds, now);
  // Fixed at mount: a delay that changes while the animation runs counts the elapsed time twice.
  const [elapsedAtMount] = useState(() => Math.round(totalMilliseconds * (1 - remainingFraction)));
  const barStyle: CSSProperties = isReducedMotion
    ? { transform: `scaleX(${remainingFraction})` }
    : { animation: `gameplay-progress-drain ${totalMilliseconds}ms linear forwards`, animationDelay: `-${elapsedAtMount}ms` };
  return <div role="timer" aria-label={`${label} ${secondsLeft}`} className="flex flex-col items-center gap-2.5">
    <span className={`font-display text-[56px] leading-none tabular-nums [text-shadow:4px_4px_0_var(--shadow-color)] ${TIMER_TEXT_CLASSES[tone]}`}>{formatClock(secondsLeft)}</span>
    <span aria-hidden="true" className="h-2 w-60 overflow-hidden rounded-full bg-border">
      <span data-phase-bar="" className={`block h-full w-full origin-left ${TIMER_BAR_CLASSES[tone]}`} style={barStyle} />
    </span>
  </div>;
}

function GapLine() {
  return <span aria-hidden="true" className="absolute left-1/2 top-4 bottom-4 w-1.5 -translate-x-1/2 rounded-md bg-peach" />;
}

const GAP_COLUMN_CLASSES = "relative flex h-[var(--card-size,168px)] w-11 items-center justify-center";

// An open gap during betting: a line with a round drop spot, both a click and a keyboard target.
export function BetTarget({ label, isHighlighted = false, onSelect }: { label: string; isHighlighted?: boolean; onSelect: () => void }) {
  return <button type="button" aria-label={label} onClick={onSelect} data-bet-target="" className={`group cursor-pointer rounded-full focus-visible:outline-none ${GAP_COLUMN_CLASSES}`}>
    <GapLine />
    <span aria-hidden="true" data-drop-spot="" className={`relative size-11 rounded-full border-[3px] border-dashed border-peach bg-background transition-transform group-hover:scale-110 group-focus-visible:scale-110 group-focus-visible:ring-4 group-focus-visible:ring-ring motion-reduce:transition-none ${isHighlighted ? "scale-125 bg-peach" : ""}`} />
  </button>;
}

interface BetTokenProps {
  bettorName?: string;
  colorIndex: number;
  bettorAvatarUrl?: string;
  isStaged?: boolean;
}

// A token on a gap, marked with the player who bet it. A staged token still moves until betting opens.
export function BetToken({ bettorName, bettorAvatarUrl, colorIndex, isStaged = false }: BetTokenProps) {
  return <div role="img" aria-label={`${bettorName ?? "A player"}'s bet`} className={GAP_COLUMN_CLASSES}>
    <GapLine />
    <span className="relative max-lg:scale-[0.8]">
      <Coin size="large" className={isStaged ? "gameplay-wobble" : ""} />
      <PlayerAvatar name={bettorName} avatarUrl={bettorAvatarUrl} colorIndex={colorIndex} className="absolute -right-3 -top-3 size-7 border-2 border-background text-xs" />
    </span>
  </div>;
}
