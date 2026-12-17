const SECONDS_PER_MINUTE = 60;
const CLOCK_SECOND_DIGITS = 2;

export function formatClock(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / SECONDS_PER_MINUTE);
  const seconds = totalSeconds % SECONDS_PER_MINUTE;
  return `${minutes}:${String(seconds).padStart(CLOCK_SECOND_DIGITS, "0")}`;
}
