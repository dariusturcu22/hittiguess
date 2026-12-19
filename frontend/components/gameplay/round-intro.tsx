"use client";

import { useCallback, useEffect, useState } from "react";

import { PlayerAvatar } from "./game-pieces";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { serverNow } from "@/lib/server-clock";
import { pluralize } from "@/lib/pluralize";

const RING_RADIUS = 60;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const RING_VIEWBOX_SIZE = 140;
const RING_CENTER = RING_VIEWBOX_SIZE / 2;
const TICK_MILLISECONDS = 250;
const MILLISECONDS_PER_SECOND = 1_000;
const MINIMUM_VISIBLE_SECONDS = 1;

interface RoundIntroProps {
  winConditionCardCount: number;
  roundNumber: number;
  countdownSeconds: number;
  endsAt?: string;
  dj?: { name?: string; colorIndex: number };
  showDj?: boolean;
  activePlayer?: { name?: string; colorIndex: number };
  onFinished: () => void;
}

export function RoundIntro({ winConditionCardCount, roundNumber, countdownSeconds, endsAt, dj, showDj = true, activePlayer, onFinished }: RoundIntroProps) {
  const prefersReducedMotion = usePrefersReducedMotion();
  const totalMilliseconds = countdownSeconds * MILLISECONDS_PER_SECOND;
  const deadlineMilliseconds = endsAt ? Date.parse(endsAt) : undefined;
  const remainingMilliseconds = useCallback(() => {
    if (deadlineMilliseconds !== undefined) return Math.max(0, deadlineMilliseconds - serverNow());
    return totalMilliseconds;
  }, [deadlineMilliseconds, totalMilliseconds]);
  const secondsLeftAt = (remaining: number) => Math.ceil(remaining / MILLISECONDS_PER_SECOND);
  const [remainingMillisecondsState, setRemainingMillisecondsState] = useState(remainingMilliseconds);
  const secondsLeft = secondsLeftAt(remainingMillisecondsState);

  useEffect(() => {
    let hasFinished = false;
    const update = () => {
      const remaining = remainingMilliseconds();
      setRemainingMillisecondsState(remaining);
      if (remaining <= 0 && !hasFinished) {
        hasFinished = true;
        onFinished();
      }
    };
    update();
    const interval = window.setInterval(update, TICK_MILLISECONDS);
    return () => window.clearInterval(interval);
  }, [remainingMilliseconds, onFinished]);

  const elapsedMilliseconds = Math.min(totalMilliseconds, Math.max(0, totalMilliseconds - remainingMillisecondsState));
  const ringStyle = prefersReducedMotion
    ? { strokeDashoffset: RING_CIRCUMFERENCE * (1 - elapsedMilliseconds / Math.max(totalMilliseconds, 1)) }
    : {
        ["--ring-circumference" as string]: `${RING_CIRCUMFERENCE}`,
        strokeDashoffset: 0,
        animation: `gameplay-ring-drain ${totalMilliseconds}ms linear forwards`,
        animationDelay: `-${elapsedMilliseconds}ms`,
      };

  return (
    <div className="absolute inset-0 z-40 flex flex-col items-center justify-center overflow-hidden bg-background bg-dotted px-6 text-center">
      <div role="status" aria-live="polite" className="flex flex-col items-center">
        <p className="mb-[18px] text-[13px] font-bold uppercase tracking-[4px] text-muted-foreground">Target: {pluralize(winConditionCardCount, "card")}. Everyone finishes the round.</p>
        <h2 className="mb-[44px] font-display text-[72px] text-foreground [text-shadow:5px_5px_0_var(--text-shadow-on-page)]">Round {roundNumber}</h2>
      </div>
      <div className="relative mb-[48px] size-[140px]">
        <svg viewBox={`0 0 ${RING_VIEWBOX_SIZE} ${RING_VIEWBOX_SIZE}`} className="size-full -rotate-90" aria-hidden="true">
          <circle cx={RING_CENTER} cy={RING_CENTER} r={RING_RADIUS} fill="none" strokeWidth="10" className="stroke-card" />
          <circle cx={RING_CENTER} cy={RING_CENTER} r={RING_RADIUS} fill="none" strokeWidth="10" strokeLinecap="round" strokeDasharray={RING_CIRCUMFERENCE} className="stroke-primary" style={ringStyle} />
        </svg>
        <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center font-display text-[48px] tabular-nums text-foreground">{Math.max(secondsLeft, MINIMUM_VISIBLE_SECONDS)}</span>
      </div>
      <div className="flex items-center gap-[56px]">
        {showDj ? (
          <>
            <RoleAnnouncement label="First DJ" labelClassName="text-accent" ringClassName="shadow-[0_0_0_4px_var(--background),0_0_0_9px_var(--accent)]" player={dj} />
            <span className="h-[90px] w-[2px] bg-border" />
          </>
        ) : null}
        <RoleAnnouncement label="First turn" labelClassName="text-primary" ringClassName="shadow-[0_0_0_4px_var(--background),0_0_0_9px_var(--primary)]" player={activePlayer} animationDelay="-1.5s" />
      </div>
    </div>
  );
}

function RoleAnnouncement({
  label,
  labelClassName,
  ringClassName,
  player,
  animationDelay,
}: {
  label: string;
  labelClassName: string;
  ringClassName: string;
  player?: { name?: string; colorIndex: number };
  animationDelay?: string;
}) {
  return (
    <div className="gameplay-role-float flex flex-col items-center gap-[22px]" style={animationDelay ? { animationDelay } : undefined}>
      <span className={`text-[12px] font-bold uppercase tracking-[3px] ${labelClassName}`}>{label}</span>
      <div className={`rounded-full ${ringClassName}`}>
        <PlayerAvatar name={player?.name} colorIndex={player?.colorIndex ?? 0} className="size-[88px] text-[28px]" />
      </div>
      <span className="font-display text-[20px] text-foreground">{player?.name ?? "Player"}</span>
    </div>
  );
}
