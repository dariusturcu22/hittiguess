export const USUAL_START_SECONDS = 35;
export const SLOW_START_SECONDS = 45;
// After this time a start is no longer likely, so the screen promises nothing.
export const NO_ANSWER_SECONDS = 120;

const FIRST_PROGRESS = 0.03;
const HIGHEST_PROGRESS_BEFORE_READY = 0.95;
// The usual moment of each step, measured on production.
const START_STEPS = [
  { label: "Waking up the server", fromSecond: 0 },
  { label: "Loading the game", fromSecond: 19 },
  { label: "Connecting you", fromSecond: 32 },
];

export interface StartProgress {
  title: string;
  message: string;
  step: string;
  timeLeft: string;
  fraction: number;
}

export function startProgress(elapsedSeconds: number, isReady: boolean): StartProgress {
  if (isReady) return { title: "Ready!", message: "Opening hittiguess.", step: "Done", timeLeft: "", fraction: 1 };
  const fraction = Math.min(HIGHEST_PROGRESS_BEFORE_READY, FIRST_PROGRESS + (elapsedSeconds / USUAL_START_SECONDS) * (HIGHEST_PROGRESS_BEFORE_READY - FIRST_PROGRESS));
  const step = START_STEPS.filter((startStep) => elapsedSeconds >= startStep.fromSecond).at(-1)?.label ?? "";
  const title = "Starting the server";
  if (elapsedSeconds >= NO_ANSWER_SECONDS) return { title, message: "No answer yet. Still trying.", step, timeLeft: "", fraction };
  if (elapsedSeconds >= SLOW_START_SECONDS) return { title, message: "This takes longer than usual.", step, timeLeft: "Almost there", fraction };
  const secondsLeft = Math.max(1, Math.ceil(USUAL_START_SECONDS - elapsedSeconds));
  return { title, message: "Hang tight. Play this while you wait.", step, timeLeft: `About ${secondsLeft} s left`, fraction };
}
