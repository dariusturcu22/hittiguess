"use client";

import { useRef, type ReactNode } from "react";

import { useMovingItems } from "@/hooks/use-moving-items";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

// The rows of a stage. The cards inside a row use their own attribute.
const STAGE_PART_ATTRIBUTE = "data-stage-part";

export interface GameStageParts {
  // The round number with the connection and sound warnings.
  roundHeading: ReactNode;
  headerActions: ReactNode;
  status: ReactNode;
  // The player's card before it is placed, or the clock of a locked round on a phone.
  hand: ReactNode;
  ownerLabel: ReactNode;
  timeline: ReactNode;
  // Replaces the timeline while the room DJ plays the song.
  djStage: ReactNode;
  djPlayControls: ReactNode;
  djSkipControl: ReactNode;
  ownStrip: ReactNode;
  guessFields: ReactNode;
  lockInButton: ReactNode;
  skipBetButton: ReactNode;
  // The instruction of the turn, where the header has no room for it.
  note: ReactNode;
  soundButton: ReactNode;
  feedback: ReactNode;
  playersControl: ReactNode;
  chatControl: ReactNode;
  tokens: ReactNode;
}

// The chat button moves over when the tokens come or go, so it glides there.
function FooterControls({ parts, className }: { parts: GameStageParts; className: string }) {
  const controlsReference = useRef<HTMLDivElement>(null);
  const prefersReducedMotion = usePrefersReducedMotion();
  useMovingItems(controlsReference, !prefersReducedMotion, STAGE_PART_ATTRIBUTE);
  return <div ref={controlsReference} className={className}><div data-stage-part="chat">{parts.chatControl}</div>{parts.tokens}</div>;
}

// Every part is a row in the page flow, so no text size can push one part over another.
// The two outer rows are equal, which keeps the timeline at the exact center.
export function WideStage({ parts }: { parts: GameStageParts }) {
  return <section aria-label="Game stage" className={`absolute inset-0 grid grid-cols-1 overflow-y-auto overflow-x-hidden ${parts.djStage ? "grid-rows-[auto_minmax(min-content,1fr)_auto]" : "grid-rows-[minmax(min-content,1fr)_auto_minmax(min-content,1fr)]"}`}>
    <div className="relative flex min-w-0 flex-col items-center pt-[2.4dvh]">
      <div className="absolute left-6 top-5 max-w-[260px] max-xl:left-[76px] max-xl:top-9 [&_h1]:text-[19px] [&_h1]:text-muted-foreground [&_h1]:[text-shadow:none] flex flex-col items-start gap-2">{parts.roundHeading}{parts.soundButton}</div>
      <div data-game-header-actions="" className="absolute right-6 top-5 flex items-center gap-3">{parts.headerActions}</div>
      <div className="max-w-[calc(100%-26rem)] px-2 max-lg:max-w-[calc(100%-22rem)]">{parts.status}</div>
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center py-1.5">{parts.hand}{parts.djPlayControls}</div>
      {parts.djStage ? null : parts.ownerLabel}
    </div>
    <div className="relative min-w-0">{parts.djStage ? <div className="flex min-h-full items-center justify-center px-6 py-4">{parts.djStage}</div> : parts.timeline}</div>
    <div className="flex min-w-0 flex-col items-center gap-4 px-6 pb-5 [@media(max-height:780px)]:gap-2.5 [@media(max-height:780px)]:pb-3.5">
      {parts.guessFields ? <div className="flex w-full justify-center gap-3.5">{parts.guessFields}</div> : null}
      {parts.lockInButton}
      {parts.skipBetButton}
      {parts.djSkipControl}
      {parts.feedback}
      <footer className="mt-auto grid w-full grid-cols-[minmax(max-content,1fr)_minmax(0,auto)_minmax(max-content,1fr)] items-end gap-5">
        <div className="justify-self-start">{parts.playersControl}</div>
        <div className="max-w-full">{parts.ownStrip}</div>
        <FooterControls parts={parts} className="flex items-center gap-4 justify-self-end" />
      </footer>
    </div>
  </section>;
}

interface CompactStageProps {
  parts: GameStageParts;
  isStacked: boolean;
  isStatusOnOwnRow: boolean;
}

// Little room for the text: one header row, the timeline with the card, the fields and one bottom row.
export function CompactStage({ parts, isStacked, isStatusOnOwnRow }: CompactStageProps) {
  const stageReference = useRef<HTMLElement>(null);
  const prefersReducedMotion = usePrefersReducedMotion();
  useMovingItems(stageReference, !prefersReducedMotion, STAGE_PART_ATTRIBUTE);
  const dragColumns = isStacked ? "grid-cols-1" : "grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]";
  return <section ref={stageReference} aria-label="Game stage" className="absolute inset-0 grid grid-cols-1 grid-rows-[auto_minmax(min-content,1fr)_auto_auto] gap-1.5 overflow-y-auto overflow-x-hidden p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))]">
    <div>
    <header className={`flex min-h-10 items-center gap-x-1.5 ${isStatusOnOwnRow ? "flex-wrap justify-between" : ""}`}>
      <span className="size-10 shrink-0 xl:hidden" />
      <div className={`min-w-0 flex-1 ${isStatusOnOwnRow ? "order-last basis-full" : ""}`}>{parts.status}</div>
      <div data-game-header-actions="" className="flex shrink-0 items-center gap-1.5 [&>*>button]:size-10 [&>button]:size-10">{parts.headerActions}</div>
    </header>
    <div className="flex justify-center [&_h1]:sr-only">{parts.roundHeading}</div>
    </div>
    <div className="-mx-2 flex min-w-0 flex-col items-center justify-center gap-0.5">
      {parts.djStage ? <div className="flex w-full justify-center px-2">{parts.djStage}</div> : <>
        {parts.hand}
        {parts.djPlayControls ? <div className="px-2">{parts.djPlayControls}</div> : null}
        <div data-stage-part="timeline" className="relative w-full min-w-0">{parts.timeline}</div>
        {parts.ownStrip ? <div data-stage-part="own-strip" className="flex w-full justify-center px-3">{parts.ownStrip}</div> : null}
      </>}
    </div>
    <div className="flex min-w-0 flex-col items-center gap-1.5">
      {parts.soundButton}
      {parts.note}
      {parts.guessFields || parts.lockInButton ? <div data-stage-part="fields" className={`grid w-full gap-1.5 ${dragColumns}`}>{parts.guessFields}{parts.lockInButton}</div> : null}
      {parts.skipBetButton}
      {parts.djSkipControl}
      {parts.feedback}
    </div>
    <footer className="flex min-h-10 items-center justify-between gap-1.5">
      {parts.playersControl}
      <FooterControls parts={parts} className="flex items-center gap-1.5 min-[21.25rem]:gap-2.5" />
    </footer>
  </section>;
}

interface PhoneStageProps {
  parts: GameStageParts;
  isAwaitingPlacement: boolean;
}

// The normal phone screen. The header and the bottom row stay fixed over a stage of three rows.
export function PhoneStage({ parts, isAwaitingPlacement }: PhoneStageProps) {
  const hasDjControls = parts.djPlayControls !== null;
  return <>
    <header data-game-header="" className="absolute inset-x-4 top-6 z-20 flex h-12 items-center justify-between gap-3.5">
      <div className="relative z-10 min-w-0 max-[300px]:ml-[60px]">{parts.roundHeading}</div>
      <div className="pointer-events-none absolute inset-x-0 top-0 flex translate-y-[60px] flex-col items-center gap-1">{parts.status}</div>
      <div data-game-header-actions="" className="relative z-10 ml-auto flex items-center gap-3.5">{parts.headerActions}</div>
    </header>
    {parts.soundButton}
    {parts.djStage ? <section aria-label="Game stage" className={`absolute inset-x-0 bottom-[80px] flex flex-col items-center overflow-y-auto px-4 py-2 ${isAwaitingPlacement ? "top-[166px]" : "top-[142px]"}`}>
      <div className="my-auto flex w-full flex-col items-center gap-3">
        {parts.djStage}
        {parts.feedback}
      </div>
    </section> : <section aria-label="Game stage" className={`absolute inset-0 grid grid-cols-1 overflow-hidden px-1 ${hasDjControls ? "grid-rows-[minmax(0,1fr)_auto] pb-[72px] pt-[200px]" : "grid-rows-[minmax(0,1fr)_auto_minmax(min-content,1fr)]"}`}>
      {hasDjControls
        // Auto margins center the DJ controls and keep the top reachable when they are taller than the space.
        ? <div className="relative z-10 flex min-h-0 min-w-0 flex-col items-center overflow-y-auto px-4 pb-2"><div className="my-auto flex max-w-full justify-center">{parts.djPlayControls}</div></div>
        : <div className="pointer-events-none relative z-30 flex min-w-0 flex-col items-center justify-end gap-3 pb-1 *:pointer-events-auto [@media(max-height:780px)]:gap-1.5">{parts.hand}</div>}
      <div className="relative w-full justify-self-center">
        {parts.ownerLabel}
        {parts.timeline}
      </div>
      {hasDjControls ? null : <div className="relative z-10 flex min-w-0 flex-col items-center gap-2 px-4 pb-[100px] pt-2 text-center [@media(max-height:780px)]:pb-[80px] [@media(max-height:780px)]:pt-0">
        {parts.ownStrip ? <div className="w-full [@media(max-height:700px)]:-mt-3">{parts.ownStrip}</div> : null}
        {parts.guessFields ? <div className="order-2 mt-auto flex w-full flex-col justify-center gap-2">{parts.guessFields}</div> : null}
        {parts.lockInButton ? <div className="order-1 flex shrink-0 items-center justify-center">{parts.lockInButton}</div> : null}
        {parts.skipBetButton ? <>
          <div aria-hidden="true" className={`h-12 shrink-0 ${parts.ownStrip ? "[@media(max-height:780px)]:hidden" : ""}`} />
          {parts.skipBetButton}
        </> : null}
        {parts.djSkipControl}
        {parts.feedback ? <div className="order-3">{parts.feedback}</div> : null}
      </div>}
    </section>}
    <footer className="absolute inset-x-4 bottom-6 z-20 flex h-12 items-center justify-between gap-3.5">
      {parts.playersControl}
      <FooterControls parts={parts} className="flex items-center gap-4" />
    </footer>
  </>;
}
