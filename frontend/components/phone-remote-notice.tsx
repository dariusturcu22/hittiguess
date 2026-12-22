import { TriangleAlert } from "lucide-react";

export const PHONE_REMOTE_NOTICE_TEXT =
  "Playing online needs a desktop browser. Use Chrome or Edge on a Windows computer or a Mac. On a phone you can set up the game, but not DJ or hear the song.";

/**
 * Shown only on phone-sized screens, below the desktop breakpoint, before a remote-mode game.
 * Online play relies on the DJ sharing the song's audio, which a phone browser cannot do, so a
 * phone visitor is told to switch to a desktop browser. Hidden at and above the desktop breakpoint.
 */
export function PhoneRemoteNotice({ className }: { className?: string }) {
  return (
    <div
      role="status"
      data-testid="phone-remote-notice"
      className={`flex max-w-[520px] items-start gap-2 rounded-2xl border-2 border-warning bg-warning/10 px-3.5 py-2 text-[11px] font-bold leading-snug text-warning-ink lg:hidden ${className ?? ""}`}
    >
      <TriangleAlert className="mt-px size-3.5 shrink-0" />
      <span className="flex-1">{PHONE_REMOTE_NOTICE_TEXT}</span>
    </div>
  );
}
