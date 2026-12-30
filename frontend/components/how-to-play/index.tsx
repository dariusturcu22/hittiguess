"use client";

import { useState, type ReactNode } from "react";
import { X } from "lucide-react";

import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/shadcn/sheet";
import { useIsMobile } from "@/hooks/use-mobile";

// The wording of the How to play panel matches docs/FRONTEND_CONTENT.md.
const HOW_TO_PLAY_STEPS: { heading: string; text: string }[] = [
  { heading: "Listen", text: "The DJ plays a song on YouTube." },
  { heading: "Place", text: "Put it on your timeline by release year, then lock it in." },
  { heading: "Guess", text: "Name the song and artist on your turn to earn a token." },
  { heading: "Bet", text: "Spend a token on another spot. If you are right and they are wrong, you take the card." },
  { heading: "Win", text: "Reach the target. After that round, most cards wins." },
];

const HOW_TO_PLAY_TOPICS: { heading: string; text: string }[] = [
  { heading: "Rounds", text: "Everyone starts with one card and two tokens. A round gives each player one turn. You have 3 minutes to lock your card in." },
  { heading: "Tokens and bets", text: "Get the title and at least one artist right on your turn to earn one token. After a lock-in, other players have 30 seconds to bet one token on a free spot. If the card is placed wrong, the first bet on a right spot wins it. Spent tokens do not come back." },
  { heading: "The DJ", text: "One player is the DJ, rotating or fixed. The DJ opens the song on YouTube and does not place cards, guess or bet. Before the reveal, the DJ can skip a song, at most 3 times a game. The same player then gets a new song and bets are returned." },
  { heading: "One room", text: "Play on your phones. The DJ plays the song out loud, and a TV or laptop can show the board." },
  { heading: "Online and the audio check", text: "Online play needs Chrome or Edge on a Windows computer or a Mac. Before the game, each DJ shares their whole screen with system audio and keeps sharing until the game ends." },
];

export function HowToPlay() {
  return (
    <div className="flex flex-col gap-6">
    <ol className="flex flex-col gap-4">
      {HOW_TO_PLAY_STEPS.map((step, index) => (
        <li key={step.heading} className="flex items-start gap-3.5">
          <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent font-display text-sm text-accent-foreground">{index + 1}</span>
          <div>
            <h3 className="font-display text-sm uppercase text-card-foreground">{step.heading}</h3>
            <p className="mt-0.5 text-sm leading-snug text-muted-foreground">{step.text}</p>
          </div>
        </li>
      ))}
    </ol>
      {HOW_TO_PLAY_TOPICS.map((topic) => (
        <section key={topic.heading}>
          <h3 className="font-display text-sm uppercase text-card-foreground">{topic.heading}</h3>
          <p className="mt-0.5 text-sm leading-snug text-muted-foreground">{topic.text}</p>
        </section>
      ))}
    </div>
  );
}

export function HowToPlaySheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const isMobile = useIsMobile();
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isMobile ? "bottom" : "right"}
        showCloseButton={false}
        className={
          isMobile
            ? "max-h-[90dvh] overflow-y-auto rounded-t-[28px] border-t-0 bg-card px-5 pb-[max(2rem,env(safe-area-inset-bottom))] pt-6 text-card-foreground"
            : "w-[min(510px,100vw)] overflow-y-auto border-l-0 bg-card p-10 text-card-foreground sm:max-w-none"
        }
      >
        <div className="flex items-center justify-between">
          <SheetTitle className="font-display text-2xl uppercase text-card-foreground">How to play</SheetTitle>
          <SheetClose asChild>
            <button type="button" aria-label="Close how to play" className="flex size-10 items-center justify-center rounded-full border-2 border-border text-card-foreground">
              <X className="size-5" aria-hidden="true" />
            </button>
          </SheetClose>
        </div>
        <div className={isMobile ? "" : "mt-2"}>
          <HowToPlay />
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function HowToPlayButton({ className, children }: { className?: string; children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button type="button" aria-label="How to play" className={className} onClick={() => setIsOpen(true)}>
        {children}
      </button>
      <HowToPlaySheet open={isOpen} onOpenChange={setIsOpen} />
    </>
  );
}
