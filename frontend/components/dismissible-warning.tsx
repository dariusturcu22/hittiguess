import { TriangleAlert, X } from "lucide-react";

export function DismissibleWarning({ message, dismissLabel, onDismiss }: { message: string; dismissLabel: string; onDismiss: () => void }) {
  return (
    <div role="status" className="flex max-w-[520px] items-start gap-2 rounded-2xl border-2 border-warning bg-warning/10 px-3.5 py-2 text-[11px] font-bold leading-snug text-warning-ink">
      <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
      <span className="flex-1">{message}</span>
      <button
        type="button"
        aria-label={dismissLabel}
        onClick={onDismiss}
        className="shrink-0 rounded-full p-0.5 transition-colors hover:bg-warning/20"
      ><X className="size-3.5" aria-hidden="true" /></button>
    </div>
  );
}
