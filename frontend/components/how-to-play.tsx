"use client";

import { X } from "lucide-react";

import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/shadcn/sheet";
import { useIsMobile } from "@/hooks/use-mobile";

// The five steps of a round, shown in the How to play panel. The wording matches
// docs/design/UI_STRINGS.md.
const HOW_TO_PLAY_STEPS: { heading: string; text: string }[] = [
  { heading: "Listen", text: "The DJ plays a song on YouTube." },
  { heading: "Place", text: "Put it on your timeline by release year, then lock it in." },
  { heading: "Guess", text: "Name the song and artist on your turn to earn a token." },
  { heading: "Bet", text: "Spend a token on another spot. If you are right and they are wrong, you take the card." },
  { heading: "Win", text: "Reach the target. After that round, most cards wins." },
];

export function HowToPlay() {
  return (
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
            ? "rounded-t-[28px] border-t-0 bg-card px-5 pb-[max(2rem,env(safe-area-inset-bottom))] pt-6 text-card-foreground"
            : "w-[min(510px,100vw)] border-l-0 bg-card p-10 text-card-foreground sm:max-w-none"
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
