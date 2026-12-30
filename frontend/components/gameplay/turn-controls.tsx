import type { ReactNode, Ref } from "react";
import { ArrowRight, Lock } from "lucide-react";

import type { GameLayoutKind } from "@/lib/game-screen-layout";

export const LOCK_IN_SIZE_CLASSES: Record<GameLayoutKind, string> = {
  phone: "min-h-[52px] min-w-[180px] px-5",
  wide: "min-h-12 min-w-[180px] px-5",
  compact: "min-h-11 w-full min-w-[140px] px-4",
};

const GUESS_FIELD_CLASSES: Record<GameLayoutKind, string> = {
  phone: "h-12 w-full text-[14px]",
  wide: "h-12 w-[300px] shrink text-[15px]",
  compact: "h-11 w-full text-[15px]",
};

const GUESS_SEND_CLASSES: Record<GameLayoutKind, string> = {
  phone: "size-11 bg-primary text-primary-foreground",
  wide: "mr-[3px] size-[38px] bg-peach text-peach-foreground",
  compact: "mr-px size-[38px] bg-peach text-peach-foreground",
};

// The round buttons around the game: the menu and the chat.
export const ROUND_BUTTON_CLASSES = "flex items-center justify-center rounded-full border-2 bg-card";

const FEEDBACK_CLASSES = "rounded-[20px] border-2 border-border bg-card px-4 py-1.5 text-xs shadow-[3px_3px_0_var(--shadow-color)]";

function feedbackToneClassName(isCorrect: boolean | null): string {
  if (isCorrect === null) return "text-muted-foreground";
  return isCorrect ? "font-semibold text-green" : "incorrect-guess-feedback text-destructive";
}

// The result of a guess. A live region of the game screen reads it out, so this text is hidden from a screen reader.
export function GuessFeedback({ text, isCorrect, className = "" }: { text: string; isCorrect: boolean | null; className?: string }) {
  return <p data-feedback-toast="" aria-hidden="true" className={`${FEEDBACK_CLASSES} ${className} ${feedbackToneClassName(isCorrect)}`}>{text}</p>;
}

interface LockInButtonProps {
  layoutKind: GameLayoutKind;
  isPending?: boolean;
  onClick?: () => void;
  ref?: Ref<HTMLButtonElement>;
}

export function LockInButton({ layoutKind, isPending = false, onClick, ref }: LockInButtonProps) {
  return <button ref={ref} type="button" onClick={onClick} disabled={isPending} aria-label={isPending ? undefined : "Lock in answer"} className={`gameplay-appear game-press inline-flex items-center justify-center gap-2 rounded-full bg-primary font-display text-[17px] text-primary-foreground shadow-[4px_4px_0_rgba(0,0,0,0.4)] disabled:cursor-not-allowed disabled:opacity-60 ${LOCK_IN_SIZE_CLASSES[layoutKind]}`}>
    <Lock className="size-4 shrink-0" strokeWidth={2.5} aria-hidden="true" />{isPending ? "Locking in…" : "Lock in"}
  </button>;
}

interface GuessPillProps {
  layoutKind: GameLayoutKind;
  icon: ReactNode;
  placeholder: string;
  label: string;
  sendLabel: string;
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  isClosed: boolean;
}

export function GuessPill({ layoutKind, icon, placeholder, label, sendLabel, value, onChange, onSubmit, isClosed }: GuessPillProps) {
  return <label data-above-keyboard="guess" className={`flex min-w-0 scroll-mb-3 items-center gap-2 rounded-full border-2 border-border bg-card pl-3.5 pr-px text-muted-foreground shadow-[3px_3px_0_rgba(0,0,0,0.3)] ${GUESS_FIELD_CLASSES[layoutKind]} ${isClosed ? "opacity-60" : ""}`}>
    {icon}
    {/* Autocorrect changes the names of artists and songs. */}
    <input aria-label={label} autoCorrect="off" autoComplete="off" spellCheck={false} enterKeyHint="send" value={isClosed ? "" : value} disabled={isClosed} onChange={(event) => onChange(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") onSubmit(); }} placeholder={placeholder} className="h-full min-w-0 flex-1 bg-transparent text-card-foreground outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed" />
    <button type="button" onClick={onSubmit} disabled={isClosed || !value.trim()} aria-label={sendLabel} className={`game-press flex shrink-0 items-center justify-center rounded-full disabled:opacity-45 ${GUESS_SEND_CLASSES[layoutKind]}`}>{isClosed ? <Lock className="size-[18px]" strokeWidth={2.5} aria-hidden="true" /> : <ArrowRight className="size-[18px]" strokeWidth={2.5} aria-hidden="true" />}</button>
  </label>;
}
