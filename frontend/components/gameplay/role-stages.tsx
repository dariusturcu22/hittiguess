"use client";

import type { KeyboardEventHandler, PointerEventHandler, ReactNode, RefObject } from "react";
import { ExternalLink, TriangleAlert, Volume2 } from "lucide-react";

import type { RoundLinkOutDTO } from "@/hooks/models/roundLinkOutDTO";
import { PLACEMENT_PREVIEW_DRAGGING_PHASE } from "@/lib/placement-preview";
import { YOUTUBE_LINK_OUT_REL, YOUTUBE_LINK_OUT_TARGET, youtubeLinkOutHref, youtubeMusicHref } from "@/lib/youtube-link-out";
import type { AudioLevelsSource } from "@/hooks/use-audio-levels";
import { Waveform } from "@/components/waveform";
import { MysteryCard, PlayerAvatar } from "./game-pieces";

export const IDLE_CARD_LABEL = "Your card. Choose a timeline position.";
export const PLACED_CARD_LABEL = "Your card, placed but not locked. Drag it to move it";

interface ActivePlacementHandProps {
  idleCardReference: RefObject<HTMLDivElement | null>;
  isPhone?: boolean;
  levelsSource: Parameters<typeof MysteryCard>[0]["levelsSource"];
  onPointerDown: PointerEventHandler<HTMLElement>;
  onKeyDown: KeyboardEventHandler<HTMLElement>;
}

// The hidden card waits small above the timeline until a drag picks it up.
export function ActivePlacementHand({ idleCardReference, isPhone = false, levelsSource, onPointerDown, onKeyDown }: ActivePlacementHandProps) {
  return <div ref={idleCardReference} className={`gameplay-card-float ${isPhone ? "mb-4 [@media(max-height:780px)]:mb-0" : ""}`}>
    <MysteryCard size="hidden" isInteractive levelsSource={levelsSource} label={IDLE_CARD_LABEL} onPointerDown={onPointerDown} onKeyDown={onKeyDown} className={isPhone ? "" : "gameplay-dragged-card"} />
  </div>;
}

interface DraggedPlacementCardProps {
  ghostReference: RefObject<HTMLDivElement | null>;
  levelsSource: Parameters<typeof MysteryCard>[0]["levelsSource"];
  liftPixels: number;
  // A small screen draws the held card smaller, so the row under it stays visible.
  scale: number;
}

// A pointer drag moves this card with transform only, so no React state updates per frame.
export function DraggedPlacementCard({ ghostReference, levelsSource, liftPixels, scale }: DraggedPlacementCardProps) {
  return <div ref={ghostReference} data-dragged-placement-card="" aria-hidden="true" className="pointer-events-none fixed left-0 top-0 z-50 will-change-transform">
    <div style={{ transform: `translate(-50%, calc(-50% - ${liftPixels}px)) rotate(-4deg)` }}>
      {/* The scale sits inside the lift, so a smaller card keeps its center. */}
      <div style={{ scale }}>
        <div className="gameplay-drag-grow">
          <MysteryCard levelsSource={levelsSource} className="gameplay-dragged-card shadow-[14px_22px_0_var(--shadow-color)] max-md:shadow-[8px_10px_0_var(--shadow-color)]" />
        </div>
      </div>
    </div>
  </div>;
}

interface SpectatorCardPreviewProps {
  levelsSource: Parameters<typeof MysteryCard>[0]["levelsSource"];
  horizontalFraction: number;
  verticalFraction: number;
  isReducedMotion?: boolean;
}

// The card that another player holds, drawn over the timeline where that player holds it.
// Safari cuts a filtered element at its own box, so the padding makes room for the shadow.
export function SpectatorCardPreview({ levelsSource, horizontalFraction, verticalFraction, isReducedMotion = false }: SpectatorCardPreviewProps) {
  return <div
    data-spectator-card-preview=""
    data-phase={PLACEMENT_PREVIEW_DRAGGING_PHASE}
    aria-hidden="true"
    className={`pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2 p-12 opacity-[0.72] saturate-[0.7] ${isReducedMotion ? "" : "transition-[left,top] duration-[60ms] ease-linear"}`}
    style={{ left: `${horizontalFraction * 100}%`, top: `${verticalFraction * 100}%` }}
  >
    <div style={{ transform: "rotate(-4deg)" }}><div className="gameplay-drag-grow"><MysteryCard levelsSource={levelsSource} className="gameplay-dragged-card shadow-[14px_22px_0_var(--shadow-color)]" /></div></div>
  </div>;
}

const DJ_BUTTON_CLASSES = "game-press inline-flex max-w-full items-center justify-center gap-2.5 text-balance rounded-full text-center max-[21.25rem]:gap-1.5 font-display leading-tight";
const DJ_OPEN_BUTTON_CLASSES = `${DJ_BUTTON_CLASSES} min-h-[52px] bg-accent px-6 py-2 text-[15px] text-accent-foreground max-[21.25rem]:px-3 max-[21.25rem]:text-[13px]`;

// The links are the only way to the song: the DJ plays it on the real YouTube page or app.
export function DjLinkButtons({ linkOut, userAgent }: { linkOut: RoundLinkOutDTO | undefined; userAgent: string }) {
  const watchUrl = linkOut?.watchUrl;
  const musicUrl = watchUrl ? youtubeMusicHref(watchUrl) : null;
  return <>
    {watchUrl
      ? <a href={youtubeLinkOutHref(watchUrl, userAgent)} target={YOUTUBE_LINK_OUT_TARGET} rel={YOUTUBE_LINK_OUT_REL} className={`${DJ_OPEN_BUTTON_CLASSES} shadow-[4px_4px_0_var(--shadow-color)]`}>Open on YouTube to play<ExternalLink className="size-[18px] shrink-0" aria-hidden="true" /></a>
      : <span className={`${DJ_OPEN_BUTTON_CLASSES} opacity-55`}>Open on YouTube to play<ExternalLink className="size-[18px] shrink-0" aria-hidden="true" /></span>}
    {musicUrl
      ? <a href={musicUrl} target={YOUTUBE_LINK_OUT_TARGET} rel={YOUTUBE_LINK_OUT_REL} className={`${DJ_BUTTON_CLASSES} min-h-[44px] border-2 border-border bg-card px-5 py-2 text-[13px] text-card-foreground max-[21.25rem]:px-4 max-[21.25rem]:text-[12px]`}>Open in YouTube Music<ExternalLink className="size-4 shrink-0" aria-hidden="true" /></a>
      : null}
  </>;
}

export function DjShareNote({ isCapturing }: { isCapturing: boolean }) {
  const NoteIcon = isCapturing ? Volume2 : TriangleAlert;
  return <div className="inline-flex max-w-full items-center gap-2 rounded-full border-2 border-warning bg-warning/10 px-3.5 py-1.5 text-[12px] font-bold text-warning-ink"><NoteIcon className="size-4 shrink-0" aria-hidden="true" />{isCapturing ? "Sharing your audio with the group" : "Play it out loud for the room."}</div>;
}

interface DjPlayInstructionsProps {
  linkOut: RoundLinkOutDTO | undefined;
  isCapturing: boolean;
  userAgent: string;
  skipControl: ReactNode;
}

// The DJ screen never shows the song's card, so the DJ learns nothing from the app before the reveal.
export function DjPlayInstructions({ linkOut, isCapturing, userAgent, skipControl }: DjPlayInstructionsProps) {
  return <div className="flex w-max max-w-full flex-col items-center">
    <div className="flex max-w-[340px] flex-col items-center gap-4 text-center max-sm:gap-2 [@media(max-height:780px)]:gap-2">
      <DjLinkButtons linkOut={linkOut} userAgent={userAgent} />
      <p className="text-sm leading-relaxed text-muted-foreground max-sm:hidden [@media(max-height:780px)]:hidden">Play it out loud. Everyone else finds out what it is when the card gets revealed.</p>
      <DjShareNote isCapturing={isCapturing} />
      {skipControl}
    </div>
  </div>;
}

interface DjRoomStageProps {
  linkOut: RoundLinkOutDTO | undefined;
  userAgent: string;
  activePlayerName?: string;
  activePlayerColorIndex: number;
  activePlayerAvatarUrl?: string;
  // The clock of the turn, for a screen whose header does not already stand beside it.
  timeLeft?: ReactNode;
  levelsSource: AudioLevelsSource;
  skipControl: ReactNode;
}

// The room DJ never places or bets. The left panel opens the song, the right panel shows
// which player is placing and the time left, matching the room DJ mockup.
const ROOM_PANEL_CLASSES = "flex min-w-0 flex-col items-center justify-center gap-3 rounded-[20px] border-2 border-border bg-card p-5 text-center max-[21.25rem]:gap-2 max-[21.25rem]:p-3 sm:gap-4 sm:p-8 [@media(max-height:600px)]:gap-2 [@media(max-height:600px)]:p-4";

export function DjRoomStage({ linkOut, userAgent, activePlayerName, activePlayerColorIndex, activePlayerAvatarUrl, timeLeft, levelsSource, skipControl }: DjRoomStageProps) {
  const watchUrl = linkOut?.watchUrl;
  const musicUrl = watchUrl ? youtubeMusicHref(watchUrl) : null;
  const placingName = activePlayerName ?? "the player";
  return <div className="flex w-full max-w-[1040px] flex-col items-center gap-3 sm:gap-4">
    <div className="grid w-full gap-3 sm:grid-cols-2 sm:gap-5">
    <section className={ROOM_PANEL_CLASSES}>
      <span className="font-display text-xs uppercase tracking-[0.2em] text-muted-foreground">Song</span>
      {watchUrl
        ? <a href={youtubeLinkOutHref(watchUrl, userAgent)} target={YOUTUBE_LINK_OUT_TARGET} rel={YOUTUBE_LINK_OUT_REL} className={`${DJ_BUTTON_CLASSES} bg-primary p-[13px_24px] text-[13px] text-primary-foreground shadow-[4px_4px_0_var(--shadow-color)] max-[21.25rem]:px-3 max-[21.25rem]:text-[12px]`}>Open on YouTube to play<ExternalLink className="size-4 shrink-0" aria-hidden="true" /></a>
        : <span className={`${DJ_BUTTON_CLASSES} bg-primary p-[13px_24px] text-[13px] text-primary-foreground opacity-55 max-[21.25rem]:px-3 max-[21.25rem]:text-[12px]`}>Open on YouTube to play<ExternalLink className="size-4 shrink-0" aria-hidden="true" /></span>}
      {musicUrl
        ? <a href={musicUrl} target={YOUTUBE_LINK_OUT_TARGET} rel={YOUTUBE_LINK_OUT_REL} className={`${DJ_BUTTON_CLASSES} border-2 border-border bg-background p-[11px_22px] text-[13px] text-card-foreground max-[21.25rem]:px-3 max-[21.25rem]:text-[12px]`}>Open in YouTube Music<ExternalLink className="size-4 shrink-0" aria-hidden="true" /></a>
        : null}
      <p className="text-xs text-muted-foreground">Play it out loud for the room.</p>
    </section>
    <section className={ROOM_PANEL_CLASSES}>
      <span className="font-display text-xs uppercase tracking-[0.2em] text-muted-foreground">Now placing</span>
      <PlayerAvatar name={activePlayerName} avatarUrl={activePlayerAvatarUrl} colorIndex={activePlayerColorIndex} className="size-14 text-lg sm:size-16 sm:text-xl" />
      <span className="max-w-full font-display text-xl leading-tight text-card-foreground [overflow-wrap:anywhere]">{placingName}</span>
      {timeLeft ? <span className="inline-flex flex-wrap items-center justify-center gap-x-2 rounded-full border-2 border-peach px-4 py-1.5 font-display text-[13px] text-primary">Time left{timeLeft}</span> : null}
      <Waveform levelsSource={levelsSource} className="h-8 w-auto text-green sm:h-10" />
      <p className="text-xs text-muted-foreground">Waiting for {placingName} to lock in</p>
    </section>
    </div>
    {skipControl}
    <p className="text-center text-xs text-muted-foreground">You&apos;re the DJ. You don&apos;t place cards or bet.</p>
  </div>;
}
