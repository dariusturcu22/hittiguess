import { useState, type CSSProperties } from "react";

import { useSecondsLeft } from "@/hooks/use-seconds-left";
import { fractionRemaining } from "@/lib/gameplay-round";
import { formatClock } from "@/lib/format-clock";
import { serverNow } from "@/lib/server-clock";
import { Coin, PlayerAvatar } from "./game-pieces";

export type PhaseTimerTone = "locked" | "betting";

const TIMER_TEXT_CLASSES: Record<PhaseTimerTone, string> = { locked: "text-peach-ink", betting: "text-destructive" };
const TIMER_BAR_CLASSES: Record<PhaseTimerTone, string> = { locked: "bg-peach", betting: "bg-destructive" };

const MILLISECONDS_PER_SECOND = 1_000;

interface PhaseTimerProps {
  deadline: string | undefined;
  totalMilliseconds: number;
  tone: PhaseTimerTone;
  label: string;
  isReducedMotion?: boolean;
}

// A large clock over a draining bar. The key of the caller restarts it for each deadline.
export function PhaseTimer({ deadline, totalMilliseconds, tone, label, isReducedMotion = false }: PhaseTimerProps) {
  const secondsLeft = useSecondsLeft(deadline) ?? 0;
  // Fixed at mount: a delay that changes while the animation runs counts the elapsed time twice.
  const [elapsedAtMount] = useState(() => Math.round(totalMilliseconds * (1 - fractionRemaining(deadline, totalMilliseconds, serverNow()))));
  const barStyle: CSSProperties = isReducedMotion
    ? { transform: `scaleX(${Math.min(1, (secondsLeft * MILLISECONDS_PER_SECOND) / totalMilliseconds)})` }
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

const GAP_COLUMN_CLASSES = "relative flex h-[var(--card-size,168px)] items-center justify-center";
const FLOATING_COLUMN_CLASSES = "w-11";
// On a wide screen the column has its own room between the cards, so the spot covers no card.
const ROOMY_COLUMN_CLASSES = "w-16 shrink-0 mx-[calc(var(--timeline-gap,0px)*-1)]";

function columnClasses(isRoomy: boolean): string {
  return `${GAP_COLUMN_CLASSES} ${isRoomy ? ROOMY_COLUMN_CLASSES : FLOATING_COLUMN_CLASSES}`;
}

// Holds the room of a bet column before betting opens, so the cards do not jump when it does.
export function BetColumnSpace() {
  return <div aria-hidden="true" data-bet-space="" className={columnClasses(true)} />;
}

// An open gap during betting: a line with a round drop spot, both a click and a keyboard target.
export function BetTarget({ label, isHighlighted = false, isRoomy = false, onSelect }: { label: string; isHighlighted?: boolean; isRoomy?: boolean; onSelect: () => void }) {
  return <button type="button" aria-label={label} onClick={onSelect} data-bet-target="" className={`gameplay-appear group cursor-pointer rounded-full focus-visible:outline-none ${columnClasses(isRoomy)}`}>
    <GapLine />
    <span aria-hidden="true" data-drop-spot="" className={`relative rounded-full border-[3px] border-dashed border-peach transition-[background-color] duration-150 group-hover:bg-card group-focus-visible:ring-4 group-focus-visible:ring-ring ${isRoomy ? "size-[50px]" : "size-11"} ${isHighlighted ? "bg-peach" : "bg-background"}`} />
  </button>;
}

const BET_PICTURE_CLASSES = "size-[52px] border-4 border-background text-lg shadow-[3px_3px_0_var(--shadow-color)]";

interface BetTokenProps {
  bettorName?: string;
  colorIndex: number;
  bettorAvatarUrl?: string;
  isStaged?: boolean;
  isRoomy?: boolean;
}

// The player who bet on a gap, with a small token under the picture, where no screen edge can cut it. A staged token still moves until betting opens.
export function BetToken({ bettorName, bettorAvatarUrl, colorIndex, isStaged = false, isRoomy = false }: BetTokenProps) {
  return <div role="img" aria-label={`${bettorName ?? "A player"}'s bet`} data-staged={isStaged || undefined} className={`z-10 ${columnClasses(isRoomy)}`}>
    <GapLine />
    <span className={`gameplay-settle relative ${isRoomy ? "" : "max-lg:scale-[0.8]"}`}>
      <PlayerAvatar name={bettorName} avatarUrl={bettorAvatarUrl} colorIndex={colorIndex} className={BET_PICTURE_CLASSES} />
      <Coin size="mini" className="absolute -bottom-2.5 left-1/2 -translate-x-1/2" />
    </span>
  </div>;
}
