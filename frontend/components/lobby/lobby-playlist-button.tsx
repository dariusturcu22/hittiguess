"use client";

import { ArrowUp, Gauge, SlidersHorizontal } from "lucide-react";

import type { UpdateGroupSettingsRequestDifficultyTier } from "@/hooks/models/updateGroupSettingsRequestDifficultyTier";
import type { LobbyPlaylistSummary } from "@/lib/lobby-model";
import { playlistColorHex } from "@/lib/playlist-colors";
import { pluralize } from "@/lib/pluralize";

const DIFFICULTY_TIERS: UpdateGroupSettingsRequestDifficultyTier[] = ["EASY", "MEDIUM", "HARD"];
const PICKER_LABEL = "Choose your playlist";
const NOTHING_CHOSEN_LABEL = "No music yet";

const PILL_CLASSES = "inline-flex h-[46px] max-w-[min(320px,calc(100vw-3rem))] items-center gap-2.5 rounded-full border border-border px-5 text-base font-medium text-muted-foreground max-md:h-auto max-md:min-h-12 max-md:max-w-full max-md:border-2 max-[300px]:px-3.5 max-md:bg-card max-md:font-bold max-md:text-foreground md:max-xl:h-12";

function PlaylistSummaryContent({ playlist }: { playlist: LobbyPlaylistSummary }) {
  return (
    <>
      <span aria-hidden="true" className="size-[18px] shrink-0 rounded-[5px]" style={{ backgroundColor: playlist.color ? playlistColorHex(playlist.color) : "var(--primary)" }} />
      <span className="truncate">{playlist.label}</span>
      {playlist.songCount === null ? null : <span className="shrink-0 tabular-nums max-[300px]:hidden">{playlist.songCount}</span>}
    </>
  );
}

function songCountDescription(playlist: LobbyPlaylistSummary): string {
  return playlist.songCount === null ? "" : `, ${pluralize(playlist.songCount, "song")}`;
}

/** Everyone but the admin sees the choice and who makes it, with nothing to press. */
export function GuestPlaylist({ playlist, adminName }: { playlist: LobbyPlaylistSummary; adminName: string }) {
  return (
    <>
      <span data-orbit-obstacle="" className={PILL_CLASSES}>
        <PlaylistSummaryContent playlist={playlist.isChosen ? playlist : { ...playlist, label: NOTHING_CHOSEN_LABEL }} />
      </span>
      <small data-orbit-obstacle="" className="block max-w-[min(320px,calc(100vw-3rem))] truncate text-[13px] leading-4 text-muted-foreground">
        {adminName} picks the playlist<span className="sr-only">{songCountDescription(playlist)}</span>
      </small>
    </>
  );
}

export function AdminPlaylistButton({ playlist, onOpen }: { playlist: LobbyPlaylistSummary; onOpen: () => void }) {
  return (
    <>
      <button
        type="button"
        data-orbit-obstacle=""
        onClick={onOpen}
        aria-label={playlist.isChosen ? `${playlist.label}${songCountDescription(playlist)}. ${PICKER_LABEL}` : playlist.label}
        className={`${PILL_CLASSES} cursor-pointer transition-colors hover:border-primary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
      >
        <PlaylistSummaryContent playlist={playlist} />
      </button>
      {playlist.isChosen ? null : (
        <small data-orbit-obstacle="" aria-hidden="true" className="flex items-center gap-1.5 text-[13px] leading-4 text-muted-foreground">
          <ArrowUp className="size-3.5" />
          {PICKER_LABEL}
        </small>
      )}
    </>
  );
}

interface TierPanelProps {
  selectedTier: UpdateGroupSettingsRequestDifficultyTier;
  isTierSource: boolean;
  isSaving: boolean;
  error: string;
  onSelectTier: (tier: UpdateGroupSettingsRequestDifficultyTier) => void;
  onOpenCustom: () => void;
  onConfirm: () => void;
  onClose: () => void;
}

export function PlaylistTierPanel({ selectedTier, isTierSource, isSaving, error, onSelectTier, onOpenCustom, onConfirm, onClose }: TierPanelProps) {
  const optionClasses = (isSelected: boolean) => `inline-flex min-h-11 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border-2 px-3 font-display text-[12px] ${isSelected ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground"}`;
  return (
    <>
      <button type="button" aria-label="Close start options" onClick={onClose} className="fixed inset-0 z-30 cursor-default" />
      <section aria-label="Start options" className="absolute top-full z-40 mt-3 w-[480px] max-w-[calc(100vw-2rem)] rounded-[18px] border-[3px] border-border bg-card p-5 text-left shadow-[6px_6px_0_var(--shadow-color)] md:right-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {DIFFICULTY_TIERS.map((tier) => {
            const isSelected = isTierSource && selectedTier === tier;
            const iconColor = isSelected ? "text-primary-foreground" : tier === "EASY" ? "text-green" : tier === "HARD" ? "text-destructive" : "text-warning-ink";
            return (
              <button key={tier} type="button" onClick={() => onSelectTier(tier)} aria-pressed={isSelected} className={optionClasses(isSelected)}>
                <Gauge className={`size-3.5 ${iconColor}`} />
                {tier.charAt(0) + tier.slice(1).toLowerCase()}
              </button>
            );
          })}
          <span aria-hidden="true" className="h-[28px] border-l border-border max-sm:hidden" />
          <button type="button" onClick={onOpenCustom} aria-pressed={!isTierSource} className={optionClasses(!isTierSource)}>
            <SlidersHorizontal className="size-3.5" />
            Custom
          </button>
        </div>
        <button type="button" onClick={onConfirm} disabled={isSaving} className="mt-4 min-h-11 cursor-pointer rounded-full bg-accent px-6 font-display text-[12px] text-accent-foreground disabled:opacity-60">
          {isSaving ? "Saving" : "Confirm"}
        </button>
        <p className="mt-2 text-[12px] text-muted-foreground">Songs are picked when the game starts.</p>
        {error ? <p role="alert" className="mt-3 text-sm text-destructive">{error}</p> : null}
      </section>
    </>
  );
}
