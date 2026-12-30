"use client";

import { useState, type ReactNode } from "react";
import { Plus } from "lucide-react";

import { BetPicture, GuessPicture, ListenPicture, PlacePicture, WinPicture } from "./step-pictures";
import { TutorialVideo } from "./tutorial-video";

interface Step {
  heading: string;
  text: string;
  picture: ReactNode;
  numberClasses: string;
  headingClasses: string;
  placeClasses: string;
}

// The wording of the How to play pop-up matches docs/FRONTEND_CONTENT.md.
// On a computer the steps run down the left side and then along the bottom, around the video.
const STEPS: Step[] = [
  { heading: "Listen", text: "The DJ plays a song on YouTube.", picture: <ListenPicture />, numberClasses: "bg-peach text-peach-foreground", headingClasses: "text-peach-ink", placeClasses: "md:col-start-1 md:row-start-1" },
  { heading: "Place", text: "Put it on your timeline by release year, then lock it in.", picture: <PlacePicture />, numberClasses: "bg-blue text-blue-foreground", headingClasses: "text-blue", placeClasses: "md:col-start-1 md:row-start-2" },
  { heading: "Guess", text: "Name the song and artist on your turn to earn a token.", picture: <GuessPicture />, numberClasses: "bg-green text-green-foreground", headingClasses: "text-green", placeClasses: "md:col-start-1 md:row-start-3" },
  { heading: "Bet", text: "Spend a token on another spot. If you are right and they are wrong, you take the card.", picture: <BetPicture />, numberClasses: "bg-destructive text-destructive-foreground", headingClasses: "text-destructive", placeClasses: "md:col-start-2 md:row-start-3" },
  { heading: "Win", text: "Reach the target. After that round, most cards wins.", picture: <WinPicture />, numberClasses: "bg-warning text-warning-foreground", headingClasses: "text-warning-ink", placeClasses: "md:col-start-3 md:row-start-3" },
];

const RULES: { heading: string; text: string }[] = [
  { heading: "Rounds", text: "Everyone starts with one card and two tokens. A round gives each player one turn. You have 3 minutes to lock your card in." },
  { heading: "Tokens and bets", text: "Get the title and at least one artist right on your turn to earn one token. After a lock-in, other players have 30 seconds to bet one token on a free spot. If the card is placed wrong, the first bet on a right spot wins it. Spent tokens do not come back." },
  { heading: "The DJ", text: "One player is the DJ, rotating or fixed. The DJ opens the song on YouTube and does not place cards, guess or bet. Before the reveal, the DJ can skip a song, at most 3 times a game. The same player then gets a new song and bets are returned." },
  { heading: "One room", text: "Play on your phones. The DJ plays the song out loud, and a TV or laptop can show the board." },
  { heading: "Online and the audio check", text: "Online play needs Chrome or Edge on a Windows computer or a Mac. Before the game, each DJ shares their whole screen with system audio and keeps sharing until the game ends." },
];

const RULES_ID = "how-to-play-rules";

function AllRules() {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <section className="shrink-0 rounded-[20px] border-2 border-border">
      <h3>
        <button type="button" aria-expanded={isOpen} aria-controls={RULES_ID} onClick={() => setIsOpen((wasOpen) => !wasOpen)} className="flex min-h-12 w-full cursor-pointer items-center justify-between rounded-[18px] px-4 text-left font-semibold text-foreground focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring">
          All rules
          <Plus className={`size-5 transition-transform duration-200 motion-reduce:transition-none ${isOpen ? "rotate-45" : ""}`} aria-hidden="true" />
        </button>
      </h3>
      <div id={RULES_ID} hidden={!isOpen} className="grid gap-x-8 gap-y-4 px-4 pb-4 pt-1 md:grid-cols-2 [&[hidden]]:hidden">
        {RULES.map((rule) => (
          <section key={rule.heading}>
            <h4 className="font-display text-sm uppercase text-card-foreground">{rule.heading}</h4>
            <p className="mt-0.5 text-sm leading-snug text-foreground">{rule.text}</p>
          </section>
        ))}
      </div>
    </section>
  );
}

export function HowToPlay() {
  return (
    <>
      <div className="grid gap-4 md:grid-cols-3">
        <div className="md:col-span-2 md:col-start-2 md:row-span-2 md:row-start-1"><TutorialVideo /></div>
        <ol className="contents">
          {STEPS.map((step, index) => (
            <li key={step.heading} className={`flex flex-col overflow-hidden rounded-[20px] border-2 border-border bg-background ${step.placeClasses}`}>
              {step.picture}
              <div className="flex flex-1 gap-3 border-t-2 border-border bg-card px-4 py-3">
                <span aria-hidden="true" className={`flex size-8 shrink-0 items-center justify-center rounded-full font-display text-sm ${step.numberClasses}`}>{index + 1}</span>
                <div>
                  <h3 className={`font-display text-base uppercase ${step.headingClasses}`}>{step.heading}</h3>
                  <p className="mt-0.5 text-sm leading-snug text-foreground">{step.text}</p>
                </div>
              </div>
            </li>
          ))}
        </ol>
      </div>
      <AllRules />
    </>
  );
}
