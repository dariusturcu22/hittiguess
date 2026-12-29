"use client";

import { useState } from "react";
import { Check, SkipForward } from "lucide-react";

import { useLeavingValue } from "@/hooks/use-leaving-value";
import { ModalSurface } from "@/components/modal-surface";
import { ReportSummaryDTOReason } from "@/hooks/models/reportSummaryDTOReason";
import { SONG_SKIP_REASON_OPTIONS, SONG_SKIPPED_NOTICE_TEXT, type SongSkipReason } from "@/lib/song-skip";
import { pluralize } from "@/lib/pluralize";

interface SkipSongRowProps {
  skipsRemaining: number;
  isPending: boolean;
  onOpen: () => void;
}

// The DJ's own row, kept apart from the Open on YouTube link so one is not pressed for the other.
export function SkipSongRow({ skipsRemaining, isPending, onOpen }: SkipSongRowProps) {
  const hasSkipsLeft = skipsRemaining > 0;
  return <div className="flex max-w-full flex-wrap items-center justify-center gap-x-3.5 gap-y-1">
    <button type="button" onClick={onOpen} disabled={!hasSkipsLeft || isPending} className="game-press inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-muted-foreground/60 bg-transparent px-5 font-display text-[15px] text-foreground enabled:hover:border-primary disabled:cursor-not-allowed disabled:opacity-55">
      <SkipForward className="size-[18px]" aria-hidden="true" />{isPending ? "Skipping…" : "Skip song"}
    </button>
    <span className="text-sm text-muted-foreground">{hasSkipsLeft ? `${pluralize(skipsRemaining, "skip")} left` : "No skips left"}</span>
  </div>;
}

interface SkipSongDialogProps {
  open: boolean;
  skipsRemaining: number;
  onOpenChange: (open: boolean) => void;
  onConfirm: (reason: SongSkipReason) => void;
}

export function SkipSongDialog({ open, skipsRemaining, onOpenChange, onConfirm }: SkipSongDialogProps) {
  return <ModalSurface open={open} onOpenChange={onOpenChange} title="Skip this song?" showHandleOnPhone>
    <SkipSongForm skipsRemaining={skipsRemaining} onCancel={() => onOpenChange(false)} onConfirm={onConfirm} />
  </ModalSurface>;
}

// Mounted with the dialog, so every opening starts on the first reason.
function SkipSongForm({ skipsRemaining, onCancel, onConfirm }: { skipsRemaining: number; onCancel: () => void; onConfirm: (reason: SongSkipReason) => void }) {
  const [selectedReason, setSelectedReason] = useState<SongSkipReason>(ReportSummaryDTOReason.BROKEN_LINK);
  return <>
    <p className="text-sm leading-relaxed text-muted-foreground">The same player gets a new song. This song will not come back in this game. Other players will not see its title or year.</p>
    <fieldset className="flex min-w-0 flex-wrap gap-2.5">
      <legend className="mb-2.5 font-display text-xs uppercase tracking-[0.2em] text-muted-foreground">Why skip?</legend>
      {SONG_SKIP_REASON_OPTIONS.map(({ reason, label }) => <label key={reason} className="relative inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border-2 border-border-strong bg-background px-[18px] text-sm font-semibold text-foreground has-checked:border-accent has-checked:bg-accent/15 has-checked:text-accent has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring">
        <input type="radio" name="skip-reason" value={reason} checked={selectedReason === reason} onChange={() => setSelectedReason(reason)} className="peer sr-only" />
        <Check className="hidden size-4 peer-checked:block" aria-hidden="true" />{label}
      </label>)}
    </fieldset>
    <p className="text-sm leading-relaxed text-muted-foreground">The song is reported to the admins so they can fix it. You have {pluralize(skipsRemaining, "skip")} left in this game.</p>
    <div className="flex flex-col-reverse gap-3 md:flex-row">
      <button type="button" onClick={onCancel} className="lib-btn lib-btn-secondary min-h-12 flex-1">Keep playing</button>
      <button type="button" onClick={() => onConfirm(selectedReason)} className="lib-btn lib-btn-primary min-h-12 flex-1">Skip song</button>
    </div>
  </>;
}

// Carries no song data. The skipped song stays hidden.
export function SongSkippedNotice({ isVisible, className = "" }: { isVisible: boolean; className?: string }) {
  const { shownValue, isLeaving } = useLeavingValue(isVisible ? SONG_SKIPPED_NOTICE_TEXT : null);
  if (shownValue === null) return null;
  return <div aria-hidden="true" data-song-skipped-notice="" data-leaving={isLeaving || undefined} className={`gameplay-message pointer-events-none absolute inset-x-2 z-30 mx-auto flex min-h-14 w-fit max-w-full [--message-shift-y:-8px] items-center gap-3 rounded-2xl border-2 border-border bg-card py-2 pl-3 pr-6 text-base font-bold text-card-foreground shadow-[4px_4px_0_var(--shadow-color)] ${className}`}>
    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground"><SkipForward className="size-4" aria-hidden="true" /></span>
    {shownValue}
  </div>;
}
