import { Check, Sparkle, X } from "lucide-react";

import { SongCard } from "./song-card";

// Positions as fractions of the card side, so the sparkles keep their place at every card size.
const SPARKLE_PLACEMENTS = [
  { left: "-7%", top: "-9%", delaySeconds: 0 },
  { left: "94%", top: "-7%", delaySeconds: -0.5 },
  { left: "88%", top: "95%", delaySeconds: -1 },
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
    <SongCard artist={artist} title={title} year={year} color={color} className={`gameplay-reveal-flip ${isCorrect ? "gameplay-revealed-correct" : "gameplay-revealed-wrong"}`} />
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

export function RevealToast({ text, isGoodNews }: { text: string; isGoodNews: boolean }) {
  const Icon = isGoodNews ? Check : X;
  return <div data-reveal-toast="" aria-hidden="true" className="absolute right-4 top-[88px] z-30 flex h-[52px] max-w-[calc(100vw-2rem)] items-center gap-2.5 whitespace-nowrap rounded-2xl border-2 border-border bg-card pl-2.5 pr-[18px] text-sm font-semibold text-card-foreground shadow-[4px_4px_0_var(--shadow-color)] animate-in fade-in-0 slide-in-from-right-4 motion-reduce:animate-none max-lg:top-[148px] max-md:left-4 max-md:right-4 max-md:top-[176px] max-md:[@media(max-height:700px)]:top-[170px] max-md:mx-auto max-md:w-fit xl:right-6">
    <span className={`flex size-8 shrink-0 items-center justify-center rounded-full text-background ${isGoodNews ? "bg-green" : "bg-destructive"}`}><Icon className="size-4" strokeWidth={3} /></span>
    {text}
  </div>;
}
