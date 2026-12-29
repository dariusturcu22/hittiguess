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
  const [secondsLeft, setSecondsLeft] = useState(() => readSecondsLeft(deadline));
  const [trackedDeadline, setTrackedDeadline] = useState(deadline);
  if (trackedDeadline !== deadline) {
    setTrackedDeadline(deadline);
    setSecondsLeft(readSecondsLeft(deadline));
  }

  useEffect(() => {
    if (deadline === undefined) return;
    const update = () => setSecondsLeft(readSecondsLeft(deadline));
    update();
    const interval = window.setInterval(update, CLOCK_TICK_MILLISECONDS);
    return () => window.clearInterval(interval);
  }, [deadline]);

  return secondsLeft;
}
