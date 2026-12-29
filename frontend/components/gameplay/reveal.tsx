import { Check, Sparkle, X } from "lucide-react";

import { SongCard } from "./song-card";

// Positions as fractions of the card side, so the sparkles keep their place at every card size.
const SPARKLE_PLACEMENTS = [
  { left: "-7%", top: "-9%", delaySeconds: 0.12 },
  { left: "94%", top: "-7%", delaySeconds: 0.18 },
  { left: "88%", top: "95%", delaySeconds: 0.24 },
];

interface RevealedCardProps {
  artist?: string;
  title?: string;
  year?: number;
  color?: string;
  isCorrect: boolean;
}

export function RevealedCard({ artist, title, year, color, isCorrect }: RevealedCardProps) {
  return <div className="gameplay-revealed-lift relative" data-reveal-outcome={isCorrect ? "correct" : "wrong"}>
    <SongCard artist={artist} title={title} year={year} color={color} className={`gameplay-reveal-turn ${isCorrect ? "gameplay-revealed-correct" : "gameplay-revealed-wrong"}`} />
    {isCorrect ? SPARKLE_PLACEMENTS.map(({ left, top, delaySeconds }) => <Sparkle key={delaySeconds} aria-hidden="true" data-reveal-sparkle="" className="gameplay-sparkle pointer-events-none absolute size-[11%] fill-warning text-warning-ink" style={{ left, top, animationDelay: `${delaySeconds}s` }} />) : null}
  </div>;
}

interface RevealOutcome {
  isCorrect: boolean;
  viewerId?: number;
  activePlayerId?: number;
  winnerId?: number;
  winnerName?: string;
}

export function revealMessage({ isCorrect, viewerId, activePlayerId, winnerId, winnerName }: RevealOutcome): { text: string; isGoodNews: boolean } {
  const isViewerWinner = winnerId !== undefined && winnerId === viewerId;
  const name = winnerName ?? "A player";
  if (isCorrect) {
    return { text: isViewerWinner ? "Correct! It's yours." : `Correct! ${name} keeps it.`, isGoodNews: true };
  }
  if (isViewerWinner && viewerId !== activePlayerId) return { text: "Wrong. You steal it!", isGoodNews: true };
  if (winnerId !== undefined) return { text: `Wrong. ${name} steals it.`, isGoodNews: false };
  return { text: "Wrong. Card discarded.", isGoodNews: false };
}

// Only the name gives way when the line is too long, so the message keeps one line and its end.
function MessageWithName({ text, name }: { text: string; name?: string }) {
  const nameStart = name ? text.indexOf(name) : -1;
  if (!name || nameStart < 0) return <span className="min-w-0">{text}</span>;
  return <span className="flex min-w-0 whitespace-pre">
    <span className="shrink-0">{text.slice(0, nameStart)}</span>
    <span className="truncate">{name}</span>
    <span className="shrink-0">{text.slice(nameStart + name.length)}</span>
  </span>;
}

export function RevealToast({ text, name, isGoodNews }: { text: string; name?: string; isGoodNews: boolean }) {
  const Icon = isGoodNews ? Check : X;
  return <div data-reveal-toast="" aria-hidden="true" className="absolute right-4 top-[88px] z-30 flex min-h-[52px] max-w-[calc(100vw-2rem)] items-center gap-2.5 py-2 rounded-2xl border-2 border-border bg-card pl-2.5 pr-[18px] text-sm font-semibold text-card-foreground shadow-[4px_4px_0_var(--shadow-color)] gameplay-message [--message-shift-x:12px] max-lg:top-[148px] xl:right-6">
    <span className={`flex size-8 shrink-0 items-center justify-center rounded-full text-background ${isGoodNews ? "bg-green" : "bg-destructive"}`}><Icon className="size-4" strokeWidth={3} /></span>
    <MessageWithName text={text} name={name} />
  </div>;
}
