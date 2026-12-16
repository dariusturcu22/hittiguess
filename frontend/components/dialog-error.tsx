// An open modal hides the toaster from assistive technology, so a dialog shows its own errors.
export function DialogError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 p-2.5 text-xs font-medium text-destructive">
      {message}
    </p>
  );
}
