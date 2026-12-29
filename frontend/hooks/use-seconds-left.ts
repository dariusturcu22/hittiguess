"use client";

import { useEffect, useState } from "react";

import { secondsUntil } from "@/lib/gameplay-round";
import { serverNow } from "@/lib/server-clock";

const CLOCK_TICK_MILLISECONDS = 250;

function readSecondsLeft(deadline: string | undefined): number | undefined {
  return deadline === undefined ? undefined : secondsUntil(deadline, serverNow());
}

// Renders its component once a second, so a running clock never renders the page around it.
export function useSecondsLeft(deadline: string | undefined): number | undefined {
  // The value keeps its deadline, so a late tick of the clock before never shows under a new one.
  const [reading, setReading] = useState(() => ({ deadline, secondsLeft: readSecondsLeft(deadline) }));
  let currentReading = reading;
  if (reading.deadline !== deadline) {
    currentReading = { deadline, secondsLeft: readSecondsLeft(deadline) };
    setReading(currentReading);
  }

  useEffect(() => {
    if (deadline === undefined) return;
    const update = () => setReading((previous) => {
      const secondsLeft = readSecondsLeft(deadline);
      return previous.deadline === deadline && previous.secondsLeft === secondsLeft ? previous : { deadline, secondsLeft };
    });
    update();
    const interval = window.setInterval(update, CLOCK_TICK_MILLISECONDS);
    return () => window.clearInterval(interval);
  }, [deadline]);

  return currentReading.secondsLeft;
}
