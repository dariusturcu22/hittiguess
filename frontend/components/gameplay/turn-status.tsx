"use client";

import type { ReactNode } from "react";

import { useSecondsLeft } from "@/hooks/use-seconds-left";
import { formatClock } from "@/lib/format-clock";

// The marks of the own turn that a screen reader hears, instead of every tick.
const ANNOUNCED_TURN_SECONDS = [60, 30, 10];

export function TurnClock({ deadline, className = "" }: { deadline: string | undefined; className?: string }) {
  const secondsLeft = useSecondsLeft(deadline);
  if (secondsLeft === undefined) return null;
  return <b role="timer" className={`font-sans tabular-nums ${className}`}>{formatClock(secondsLeft)}</b>;
}

export function TurnTimeWarning({ deadline }: { deadline: string | undefined }) {
  const secondsLeft = useSecondsLeft(deadline);
  const announcedSeconds = ANNOUNCED_TURN_SECONDS.findLast((mark) => secondsLeft !== undefined && secondsLeft <= mark);
  return <span aria-live="assertive" data-time-warning="" className="sr-only">{announcedSeconds === undefined ? "" : `Less than ${announcedSeconds} seconds to lock in.`}</span>;
}

interface TurnStatusProps {
  title: ReactNode;
  titleClassName: string;
  clockClassName?: string;
  deadline: string | undefined;
  instruction?: string;
  isCompact?: boolean;
  // The title and the clock share one row, for a narrow screen where the status has its own row.
  isInRow?: boolean;
}

// The title, the clock and one short instruction, in this order on every state of a turn.
export function TurnStatus({ title, titleClassName, clockClassName = "text-foreground", deadline, instruction, isCompact = false, isInRow = false }: TurnStatusProps) {
  if (isCompact) return <div data-turn-status="" className={`flex min-w-0 text-center leading-tight ${isInRow ? "flex-wrap items-baseline justify-center gap-x-2 pt-1" : "flex-col items-center"}`}>
    <p data-turn-tag="" className={`line-clamp-2 max-w-full font-display text-[14px] max-[194px]:text-[12px] leading-[1.15] [overflow-wrap:anywhere] ${titleClassName}`}>{title}</p>
    <TurnClock deadline={deadline} className={`text-[16px] font-semibold ${clockClassName}`} />
  </div>;
  return <div data-turn-status="" className="flex min-w-0 flex-col items-center text-center">
    <p data-turn-tag="" className={`line-clamp-2 max-w-full text-balance font-display text-[23px] leading-[1.1] ${titleClassName}`}>{title}</p>
    <TurnClock deadline={deadline} className={`text-[34px] font-semibold leading-[1.15] ${clockClassName}`} />
    {instruction ? <p data-turn-instruction="" className="text-balance text-[15px] font-medium leading-[1.4] text-muted-foreground">{instruction}</p> : null}
  </div>;
}
