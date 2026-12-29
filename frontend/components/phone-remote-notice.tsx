"use client";

import { useId, useState } from "react";
import { ChevronDown, TriangleAlert } from "lucide-react";

const PHONE_REMOTE_NOTICE_SUMMARY = "Playing online needs a computer.";
export const PHONE_REMOTE_NOTICE_TEXT =
  "Playing online needs a desktop browser. Use Chrome or Edge on a Windows computer or a Mac. On a phone you can set up the game, but not DJ or hear the song.";

const NOTICE_CLASSES = "max-w-[520px] rounded-2xl border-2 border-warning bg-warning/10 px-3.5 text-[11px] font-bold leading-snug text-warning-ink lg:hidden";

function FoldedNotice({ className }: { className?: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const detailsId = useId();
  return (
    <div data-testid="phone-remote-notice" className={`${NOTICE_CLASSES} ${className ?? ""}`}>
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={detailsId}
        onClick={() => setIsOpen((wasOpen) => !wasOpen)}
        className="relative flex min-h-8 w-full cursor-pointer items-center justify-center gap-2 text-left text-xs before:absolute before:-inset-2"
      >
        <TriangleAlert className="size-3.5 shrink-0" aria-hidden="true" />
        {PHONE_REMOTE_NOTICE_SUMMARY}
        <ChevronDown className={`size-4 shrink-0 transition-transform ${isOpen ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      <p id={detailsId} hidden={!isOpen} className="pb-2">{PHONE_REMOTE_NOTICE_TEXT}</p>
    </div>
  );
}

/**
 * Shown only on phone-sized screens, below the desktop breakpoint, before a remote-mode game.
 * Online play relies on the DJ sharing the song's audio, which a phone browser cannot do, so a
 * phone visitor is told to switch to a desktop browser. Hidden at and above the desktop breakpoint.
 * The lobby folds it to one line, because the seats need the height.
 */
export function PhoneRemoteNotice({ className, isFoldable = false }: { className?: string; isFoldable?: boolean }) {
  if (isFoldable) return <FoldedNotice className={className} />;
  return (
    <div role="status" data-testid="phone-remote-notice" className={`flex items-start gap-2 py-2 ${NOTICE_CLASSES} ${className ?? ""}`}>
      <TriangleAlert className="mt-px size-3.5 shrink-0" />
      <span className="flex-1">{PHONE_REMOTE_NOTICE_TEXT}</span>
    </div>
  );
}
