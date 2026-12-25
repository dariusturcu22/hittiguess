"use client";

import type { CSSProperties, KeyboardEventHandler, PointerEventHandler, ReactNode, RefObject } from "react";
import { ExternalLink, TriangleAlert, Volume2 } from "lucide-react";

import type { RoundLinkOutDTO } from "@/hooks/models/roundLinkOutDTO";
import { PLACEMENT_PREVIEW_DRAGGING_PHASE, type PlacementPreviewMessage } from "@/lib/placement-preview";
import { YOUTUBE_LINK_OUT_REL, YOUTUBE_LINK_OUT_TARGET, youtubeLinkOutHref, youtubeMusicHref } from "@/lib/youtube-link-out";
import type { AudioLevelsSource } from "@/hooks/use-audio-levels";
import { MysteryCard, PlayerAvatar, SoundBars } from "./game-pieces";
import { CARD_SIZE_VARIABLE, SongCard } from "./song-card";

export const IDLE_CARD_LABEL = "Your card. Choose a timeline position.";
export const PLACED_CARD_LABEL = "Your card, placed but not locked. Drag it to move it";

interface ActivePlacementHandProps {
  idleCardReference: RefObject<HTMLDivElement | null>;
  levelsSource: Parameters<typeof MysteryCard>[0]["levelsSource"];
  onPointerDown: PointerEventHandler<HTMLElement>;
  onKeyDown: KeyboardEventHandler<HTMLElement>;
}

// The hidden card waits small above the timeline until a drag picks it up.
export function ActivePlacementHand({ idleCardReference, levelsSource, onPointerDown, onKeyDown }: ActivePlacementHandProps) {
  return <div ref={idleCardReference} className="gameplay-card-float mb-4 [@media(max-height:780px)]:mb-0">
    <MysteryCard size="hidden" isInteractive levelsSource={levelsSource} label={IDLE_CARD_LABEL} onPointerDown={onPointerDown} onKeyDown={onKeyDown} />
  </div>;
}

interface DraggedPlacementCardProps {
  ghostReference: RefObject<HTMLDivElement | null>;
  levelsSource: Parameters<typeof MysteryCard>[0]["levelsSource"];
  liftPixels: number;
  isReducedMotion?: boolean;
}

// A pointer drag moves this card with transform only, so no React state updates per frame.
export function DraggedPlacementCard({ ghostReference, levelsSource, liftPixels, isReducedMotion = false }: DraggedPlacementCardProps) {
  return <div ref={ghostReference} data-dragged-placement-card="" aria-hidden="true" className="pointer-events-none fixed left-0 top-0 z-50 will-change-transform">
    <div style={{ transform: `translate(-50%, calc(-50% - ${liftPixels}px)) rotate(-4deg)` }}>
      {/* The scale sits inside the lift, so a phone card is smaller without moving its center. */}
      <div className="max-md:scale-[0.72]">
        <div className={isReducedMotion ? undefined : "gameplay-drag-grow"}>
          <MysteryCard levelsSource={levelsSource} className="gameplay-dragged-card shadow-[14px_22px_0_var(--shadow-color)] max-md:shadow-[8px_10px_0_var(--shadow-color)]" />
        </div>
      </div>
    </div>
  </div>;
}

interface SpectatorCardPreviewProps {
  preview: PlacementPreviewMessage;
  levelsSource: Parameters<typeof MysteryCard>[0]["levelsSource"];
  horizontalFraction: number;
  verticalFraction: number;
  isReducedMotion?: boolean;
}

export function SpectatorCardPreview({ preview, levelsSource, horizontalFraction, verticalFraction, isReducedMotion = false }: SpectatorCardPreviewProps) {
  return <div
    data-spectator-card-preview=""
    data-phase={preview.phase}
    aria-hidden="true"
    className={`pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2 opacity-[0.72] saturate-[0.7] ${isReducedMotion ? "" : "transition-[left,top] duration-[60ms] ease-out"}`}
    style={{ left: `${horizontalFraction * 100}%`, top: `${verticalFraction * 100}%` }}
  >
    {preview.phase === PLACEMENT_PREVIEW_DRAGGING_PHASE
      ? <div style={{ transform: "rotate(-4deg)" }}><div className={isReducedMotion ? undefined : "gameplay-drag-grow"}><MysteryCard levelsSource={levelsSource} className="gameplay-dragged-card shadow-[14px_22px_0_var(--shadow-color)]" /></div></div>
      : <div className={isReducedMotion ? undefined : "gameplay-card-float"}><MysteryCard size="hidden" levelsSource={levelsSource} /></div>}
  </div>;
}

interface DjPlayInstructionsProps {
  linkOut: RoundLinkOutDTO | undefined;
  isCapturing: boolean;
  userAgent: string;
  cardSizePixels: number;
  skipControl: ReactNode;
}

export function DjPlayInstructions({ linkOut, isCapturing, userAgent, cardSizePixels, skipControl }: DjPlayInstructionsProps) {
  const watchUrl = linkOut?.watchUrl;
  const musicUrl = watchUrl ? youtubeMusicHref(watchUrl) : null;
  return <div className="flex w-max max-w-full flex-col items-center gap-5 sm:flex-row sm:items-center sm:gap-10">
    <div style={{ [CARD_SIZE_VARIABLE]: `${cardSizePixels}px` } as CSSProperties}>
      <SongCard artist={linkOut?.artist} title={linkOut?.title} year={linkOut?.releaseYear} color={linkOut?.color} />
    </div>
    <div className="flex max-w-[340px] flex-col items-center gap-4 text-center sm:items-start sm:text-left max-sm:gap-2 [@media(max-height:780px)]:gap-2">
      {watchUrl
        ? <a href={youtubeLinkOutHref(watchUrl, userAgent)} target={YOUTUBE_LINK_OUT_TARGET} rel={YOUTUBE_LINK_OUT_REL} className="inline-flex min-h-[52px] items-center gap-2.5 rounded-full bg-accent px-6 font-display text-[15px] text-accent-foreground shadow-[4px_4px_0_var(--shadow-color)] transition-transform hover:-translate-y-0.5">Open on YouTube to play<ExternalLink className="size-[18px]" aria-hidden="true" /></a>
        : <span className="inline-flex min-h-[52px] items-center gap-2.5 rounded-full bg-accent px-6 font-display text-[15px] text-accent-foreground opacity-55">Open on YouTube to play<ExternalLink className="size-[18px]" aria-hidden="true" /></span>}
      {musicUrl
        ? <a href={musicUrl} target={YOUTUBE_LINK_OUT_TARGET} rel={YOUTUBE_LINK_OUT_REL} className="inline-flex min-h-[44px] items-center gap-2.5 rounded-full border-2 border-border bg-card px-5 font-display text-[13px] text-card-foreground transition-transform hover:-translate-y-0.5">Open in YouTube Music<ExternalLink className="size-4" aria-hidden="true" /></a>
        : null}
      <p className="text-sm leading-relaxed text-muted-foreground max-sm:hidden [@media(max-height:780px)]:hidden">Play it out loud. Everyone else finds out what it is when the card gets revealed.</p>
      {isCapturing
        ? <div className="inline-flex items-center gap-2 rounded-full border-2 border-warning bg-warning/10 px-3.5 py-1.5 text-[12px] font-bold text-warning-ink"><Volume2 className="size-4" aria-hidden="true" />Sharing your audio with the group</div>
        : <div className="inline-flex items-center gap-2 rounded-full border-2 border-warning bg-warning/10 px-3.5 py-1.5 text-[12px] font-bold text-warning-ink"><TriangleAlert className="size-4" aria-hidden="true" />Play it out loud for the room.</div>}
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
  timeLeft?: string;
  levelsSource: AudioLevelsSource;
  skipControl: ReactNode;
}

// The room DJ never places or bets. The left panel opens the song, the right panel shows
// which player is placing and the time left, matching the room DJ mockup.
export function DjRoomStage({ linkOut, userAgent, activePlayerName, activePlayerColorIndex, activePlayerAvatarUrl, timeLeft, levelsSource, skipControl }: DjRoomStageProps) {
  const watchUrl = linkOut?.watchUrl;
  const musicUrl = watchUrl ? youtubeMusicHref(watchUrl) : null;
  const placingName = activePlayerName ?? "the player";
  return <div className="flex w-full max-w-[1040px] flex-col items-center gap-3 sm:gap-4">
    <div className="grid w-full gap-3 sm:grid-cols-2 sm:gap-5">
    <section className="flex flex-col items-center justify-center gap-3 rounded-[20px] border-2 border-border bg-card p-5 text-center sm:gap-4 sm:p-8">
      <span className="font-display text-xs uppercase tracking-[0.2em] text-muted-foreground">Song</span>
      {watchUrl
        ? <a href={youtubeLinkOutHref(watchUrl, userAgent)} target={YOUTUBE_LINK_OUT_TARGET} rel={YOUTUBE_LINK_OUT_REL} className="inline-flex items-center gap-[9px] rounded-full bg-primary p-[13px_24px] font-display text-[13px] text-primary-foreground shadow-[4px_4px_0_var(--shadow-color)] transition-transform hover:-translate-y-0.5">Open on YouTube to play<ExternalLink className="size-4" /></a>
        : <span className="inline-flex items-center gap-[9px] rounded-full bg-primary p-[13px_24px] font-display text-[13px] text-primary-foreground opacity-55">Open on YouTube to play<ExternalLink className="size-4" /></span>}
      {musicUrl
        ? <a href={musicUrl} target={YOUTUBE_LINK_OUT_TARGET} rel={YOUTUBE_LINK_OUT_REL} className="inline-flex items-center gap-[9px] rounded-full border-2 border-border bg-background p-[11px_22px] font-display text-[13px] text-card-foreground transition-transform hover:-translate-y-0.5">Open in YouTube Music<ExternalLink className="size-4" /></a>
        : null}
      <p className="text-xs text-muted-foreground">Play it out loud for the room.</p>
    </section>
    <section className="flex flex-col items-center justify-center gap-3 rounded-[20px] border-2 border-border bg-card p-5 text-center sm:gap-4 sm:p-8">
      <span className="font-display text-xs uppercase tracking-[0.2em] text-muted-foreground">Now placing</span>
      <PlayerAvatar name={activePlayerName} avatarUrl={activePlayerAvatarUrl} colorIndex={activePlayerColorIndex} className="size-14 text-lg sm:size-16 sm:text-xl" />
      <span className="max-w-full truncate font-display text-xl text-card-foreground">{placingName}</span>
      {timeLeft ? <span className="inline-flex items-center gap-2 rounded-full border-2 border-peach px-4 py-1.5 font-display text-[13px] text-primary">Time left<b className="font-sans tabular-nums text-foreground">{timeLeft}</b></span> : null}
      <SoundBars levelsSource={levelsSource} widthClassName="w-12" heightClassName="h-8 sm:h-10" />
      <p className="text-xs text-muted-foreground">Waiting for {placingName} to lock in</p>
    </section>
    </div>
    {skipControl}
    <p className="text-center text-xs text-muted-foreground">You&apos;re the DJ. You don&apos;t place cards or bet.</p>
  </div>;
}
