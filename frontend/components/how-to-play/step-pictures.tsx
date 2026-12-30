import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { Menu, MessageCircle, Music2, UserRound } from "lucide-react";

import { BetToken } from "@/components/gameplay/betting";
import { MysteryCard, PlayerStack, TokenPile } from "@/components/gameplay/game-pieces";
import { DjLinkButtons } from "@/components/gameplay/role-stages";
import { CARD_SIZE_VARIABLE, SongCard } from "@/components/gameplay/song-card";
import { GuessFeedback, GuessPill, LockInButton, ROUND_BUTTON_CLASSES } from "@/components/gameplay/turn-controls";
import type { ResultRow } from "@/components/results/results-model";
import { SharedPlacesPodium } from "@/components/results/shared-places-podium";
import resultsStyles from "@/components/results/results.module.css";
import { readyMadeAvatar } from "@/lib/ready-made-pictures";

const PHONE_WIDTH_PIXELS = 390;
const PICTURE_ASPECT_RATIO = 1.65;
const EXAMPLE_WATCH_URL = "https://www.youtube.com/watch?v=FTQbiNvZqaY";
const GREEN_CARD = "#a6e3a1";
const BLUE_CARD = "#89b4fa";
const PINK_CARD = "#f5c2e7";
const SKY_CARD = "#74c7ec";

const LEO = { id: 1, name: "Leo", avatarUrl: readyMadeAvatar("lion"), colorIndex: 0 };
const ZOE = { id: 2, name: "Zoe", avatarUrl: readyMadeAvatar("cat"), colorIndex: 1 };
const SAM = { id: 3, name: "Sam", avatarUrl: readyMadeAvatar("rabbit"), colorIndex: 2 };
const PODIUM_ROWS: ResultRow[] = [
  { ...LEO, playerId: LEO.id, value: 6, rank: 1 },
  { ...SAM, playerId: SAM.id, value: 5, rank: 2 },
  { ...ZOE, playerId: ZOE.id, value: 4, rank: 3 },
];

interface PictureProps {
  children: ReactNode;
  // The width of the screen that the picture shows. A smaller width brings the parts closer.
  screenWidth?: number;
  cardSize?: number;
  className?: string;
}

// Shows live parts of the game screen at the size of a phone and scales them to the box,
// so the pictures always look like the game. Nothing in a picture can be used or read out.
function Picture({ children, screenWidth = PHONE_WIDTH_PIXELS, cardSize, className = "" }: PictureProps) {
  const boxReference = useRef<HTMLDivElement>(null);
  const screenReference = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const box = boxReference.current;
    const screen = screenReference.current;
    if (!box || !screen) return;
    const fit = () => { screen.style.transform = `scale(${box.clientWidth / screenWidth})`; };
    fit();
    const resizeObserver = new ResizeObserver(fit);
    resizeObserver.observe(box);
    return () => resizeObserver.disconnect();
  }, [screenWidth]);

  const screenStyle = { width: screenWidth, height: screenWidth / PICTURE_ASPECT_RATIO, ...(cardSize ? { [CARD_SIZE_VARIABLE]: `${cardSize}px` } : {}) } as CSSProperties;
  return (
    <div ref={boxReference} aria-hidden="true" inert className="relative w-full overflow-hidden bg-dotted" style={{ aspectRatio: PICTURE_ASPECT_RATIO }}>
      <div ref={screenReference} style={screenStyle} className={`absolute left-0 top-0 flex origin-top-left flex-col items-center ${className}`}>{children}</div>
    </div>
  );
}

function TimelineLabel({ children }: { children: ReactNode }) {
  return <p className="text-xs font-semibold tracking-[0.5px] text-foreground opacity-55">{children}</p>;
}

export function ListenPicture() {
  return (
    <Picture className="justify-center gap-4 [--accent-foreground:var(--primary-foreground)] [--accent:var(--primary)]">
      <DjLinkButtons linkOut={{ watchUrl: EXAMPLE_WATCH_URL }} userAgent="" />
    </Picture>
  );
}

export function PlacePicture() {
  return (
    <Picture screenWidth={444} cardSize={132} className="justify-between pb-2.5 pt-1.5">
      <TimelineLabel>Your timeline</TimelineLabel>
      <div className="flex items-center gap-1">
        <SongCard artist="Blondie" title="Heart of Glass" year={1978} color={GREEN_CARD} />
        <div className="gameplay-placed-tilt relative z-10"><MysteryCard className="gameplay-placed-card" /></div>
        <SongCard artist="Toto" title="Africa" year={1982} color={BLUE_CARD} />
      </div>
      <LockInButton layoutKind="phone" />
    </Picture>
  );
}

function closedGuess(label: string, placeholder: string, icon: ReactNode) {
  return <GuessPill layoutKind="phone" icon={icon} placeholder={placeholder} label={label} sendLabel="Send" value="" onChange={() => undefined} onSubmit={() => undefined} isClosed />;
}

export function GuessPicture() {
  return (
    <Picture className="justify-center gap-2 px-4">
      {closedGuess("Guess the artist", "Artists: 1 of 1", <UserRound className="size-[18px] shrink-0" />)}
      {closedGuess("Guess the title", "Title guessed", <Music2 className="size-[18px] shrink-0" />)}
      <GuessFeedback text="Title and artist in. You earned a token!" isCorrect />
      <div className="flex w-full items-center justify-between">
        <div className="flex items-center"><PlayerStack players={[{ ...LEO, isActive: true }, ZOE, SAM]} /></div>
        <span className={`size-12 ${ROUND_BUTTON_CLASSES} border-border text-card-foreground shadow-[4px_4px_0_rgba(0,0,0,0.3)]`}><Menu className="size-5" /></span>
        <div className="flex items-center gap-3">
          <span className={`size-12 ${ROUND_BUTTON_CLASSES} border-border text-card-foreground`}><MessageCircle className="size-5" /></span>
          <TokenPile tokenCount={3} label="Your tokens" />
        </div>
      </div>
    </Picture>
  );
}

export function BetPicture() {
  return (
    <Picture cardSize={168} className="justify-center gap-1.5 pb-2">
      <TimelineLabel>Zoe&apos;s timeline</TimelineLabel>
      <div className="flex items-center">
        <SongCard artist="Queen" title="Bohemian Rhapsody" year={1975} color={PINK_CARD} />
        <div className="relative z-10 flex w-[18px] items-center justify-center"><BetToken bettorName={LEO.name} bettorAvatarUrl={LEO.avatarUrl} colorIndex={LEO.colorIndex} /></div>
        <SongCard artist="Britney Spears" title="...Baby One More Time" year={1998} color={SKY_CARD} />
      </div>
    </Picture>
  );
}

export function WinPicture() {
  return (
    <Picture screenWidth={450} className={`justify-end ${resultsStyles.compactScene}`}>
      <div style={{ "--unit": "1px" } as CSSProperties}><SharedPlacesPodium rows={PODIUM_ROWS} availableWidth={PHONE_WIDTH_PIXELS} isCompact isAnimated={false} /></div>
    </Picture>
  );
}
