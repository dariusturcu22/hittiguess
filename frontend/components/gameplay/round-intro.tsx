"use client";

import { useCallback, useEffect, useState } from "react";

import { PlayerAvatar } from "./game-pieces";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { wholeSecondsLeft } from "@/lib/gameplay-round";
import { serverNow } from "@/lib/server-clock";
import { pluralize } from "@/lib/pluralize";

const RING_RADIUS = 60;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const RING_VIEWBOX_SIZE = 140;
const RING_CENTER = RING_VIEWBOX_SIZE / 2;
const TICK_MILLISECONDS = 250;
const MILLISECONDS_PER_SECOND = 1_000;
const MINIMUM_VISIBLE_SECONDS = 1;
// A page that loads with less time left goes straight to the game, because the screen would only flash.
const MINIMUM_USEFUL_MILLISECONDS = 1_000;

interface RoundIntroProps {
  winConditionCardCount: number;
  roundNumber: number;
  countdownSeconds: number;
  endsAt?: string;
  dj?: { name?: string; avatarUrl?: string; colorIndex: number };
  showDj?: boolean;
  activePlayer?: { name?: string; avatarUrl?: string; colorIndex: number };
  onFinished: () => void;
}

export function RoundIntro({ winConditionCardCount, roundNumber, countdownSeconds, endsAt, dj, showDj = true, activePlayer, onFinished }: RoundIntroProps) {
  const prefersReducedMotion = usePrefersReducedMotion();
  const totalMilliseconds = countdownSeconds * MILLISECONDS_PER_SECOND;
  // Without a deadline from the server the screen still ends after its own countdown.
  const [ownDeadlineMilliseconds] = useState(() => serverNow() + totalMilliseconds);
  const deadlineMilliseconds = endsAt ? Date.parse(endsAt) : ownDeadlineMilliseconds;
  const remainingMilliseconds = useCallback(() => Math.max(0, deadlineMilliseconds - serverNow()), [deadlineMilliseconds]);
  const [remainingMillisecondsState, setRemainingMillisecondsState] = useState(remainingMilliseconds);
  const secondsLeft = wholeSecondsLeft(remainingMillisecondsState);
  // Fixed at mount: a delay that changes while the animation runs counts the elapsed time twice.
  const [elapsedAtMount] = useState(() => Math.round(Math.max(0, totalMilliseconds - remainingMillisecondsState)));
  const isTooLate = totalMilliseconds - elapsedAtMount < MINIMUM_USEFUL_MILLISECONDS;

  useEffect(() => {
    if (isTooLate) {
      onFinished();
      return;
    }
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
  }, [isTooLate, remainingMilliseconds, onFinished]);

  if (isTooLate) return null;

  const elapsedMilliseconds = Math.min(totalMilliseconds, Math.max(0, totalMilliseconds - remainingMillisecondsState));
  const ringStyle = prefersReducedMotion
    ? { strokeDashoffset: RING_CIRCUMFERENCE * (elapsedMilliseconds / Math.max(totalMilliseconds, 1)) }
    : {
        ["--ring-circumference" as string]: `${RING_CIRCUMFERENCE}`,
        strokeDashoffset: 0,
        animation: `gameplay-ring-drain ${totalMilliseconds}ms linear forwards`,
        animationDelay: `-${elapsedAtMount}ms`,
      };

  return (
    <div className="absolute inset-0 z-40 overflow-y-auto overflow-x-hidden bg-background bg-dotted">
      <div className="flex min-h-full flex-col items-center justify-center gap-[min(2rem,4.5dvh)] px-6 py-3 text-center lg:gap-[min(3.5rem,5dvh)] max-[21.25rem]:px-3 max-[21.25rem]:pt-14">
      <div role="status" aria-live="polite" className="flex flex-col items-center gap-3 lg:gap-4">
        <p className="text-[12px] font-bold uppercase tracking-[3px] text-muted-foreground sm:text-[13px] sm:tracking-[4px]">Target: {pluralize(winConditionCardCount, "card")}. Everyone finishes the round.</p>
        <h2 className="font-display text-[min(48px,12.8vw)] leading-none text-foreground [text-shadow:5px_5px_0_var(--text-shadow-on-page)] sm:text-[min(72px,14dvh)] lg:text-[min(80px,14dvh)]">Round {roundNumber}</h2>
      </div>
      <div className="relative size-[min(140px,21dvh)] shrink-0 lg:size-[min(180px,22dvh)]">
        <svg viewBox={`0 0 ${RING_VIEWBOX_SIZE} ${RING_VIEWBOX_SIZE}`} className="size-full -rotate-90" aria-hidden="true">
          <circle cx={RING_CENTER} cy={RING_CENTER} r={RING_RADIUS} fill="none" strokeWidth="10" className="stroke-card" />
          <circle cx={RING_CENTER} cy={RING_CENTER} r={RING_RADIUS} fill="none" strokeWidth="10" strokeLinecap="round" strokeDasharray={RING_CIRCUMFERENCE} className="stroke-primary" style={ringStyle} />
        </svg>
        <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center font-display text-[min(40px,6.5dvh)] tabular-nums text-foreground lg:text-[min(48px,6.5dvh)]">{Math.max(secondsLeft, MINIMUM_VISIBLE_SECONDS)}</span>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-4 sm:gap-x-14">
        {showDj ? (
          <>
            <RoleAnnouncement label="First DJ" labelClassName="text-accent" ringClassName="shadow-[0_0_0_4px_var(--background),0_0_0_9px_var(--accent)]" player={dj} />
            <span className="h-[90px] w-[2px] bg-border max-[21.25rem]:hidden lg:h-[140px]" />
          </>
        ) : null}
        <RoleAnnouncement label="First turn" labelClassName="text-primary" ringClassName="shadow-[0_0_0_4px_var(--background),0_0_0_9px_var(--primary)]" player={activePlayer} animationDelay="-1.5s" />
      </div>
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
  player?: { name?: string; avatarUrl?: string; colorIndex: number };
  animationDelay?: string;
}) {
  return (
    <div className="gameplay-role-float flex min-w-0 max-w-full flex-col items-center gap-[min(1rem,2.2dvh)] lg:gap-5" style={animationDelay ? { animationDelay } : undefined}>
      <span className={`text-[12px] font-bold uppercase tracking-[3px] ${labelClassName}`}>{label}</span>
      <div className={`rounded-full ${ringClassName}`}>
        <PlayerAvatar name={player?.name} avatarUrl={player?.avatarUrl} colorIndex={player?.colorIndex ?? 0} className="size-[min(88px,14dvh)] text-[28px] lg:size-[min(140px,17dvh)] lg:text-[min(50px,7dvh)]" />
      </div>
      <span className="max-w-full font-display text-[18px] text-foreground [overflow-wrap:anywhere] lg:text-[20px]">{player?.name ?? "Player"}</span>
    </div>
  );
}
