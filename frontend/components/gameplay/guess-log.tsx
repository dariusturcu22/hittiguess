export interface GuessLogEntry {
  id: string;
  roundId: number;
  text: string;
  tone: "correct" | "wrong";
}

export const MAXIMUM_GUESS_LOG_ENTRIES = 2;

// The round's latest guesses, stacked in a slot of fixed height so they never cover the game or move it.
export function GuessLog({ entries }: { entries: GuessLogEntry[] }) {
  return <ol data-guess-log="" aria-hidden="true" className="flex h-11 w-full shrink-0 flex-col items-center justify-end gap-1">
    {entries.slice(-MAXIMUM_GUESS_LOG_ENTRIES).map((entry) => <li
      key={entry.id}
      className={`h-5 max-w-full truncate rounded-full border border-border bg-card px-3 text-[11px] font-semibold leading-[18px] ${entry.tone === "correct" ? "text-green" : "incorrect-guess-feedback text-destructive"}`}
    >{entry.text}</li>)}
  </ol>;
}
