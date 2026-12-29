/** A refusal of the whole form. It stays until the next try, unlike a toast. */
export function FormAlert({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs font-medium text-destructive">
      {message}
    </div>
  );
}
