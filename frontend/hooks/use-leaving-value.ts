"use client";

import { useEffect, useState } from "react";

export const LEAVE_DURATION_MILLISECONDS = 220;

// Keeps the last value on screen while its leave animation runs.
export function useLeavingValue<Value>(value: Value | null, leaveMilliseconds = LEAVE_DURATION_MILLISECONDS): { shownValue: Value | null; isLeaving: boolean } {
  const [shownValue, setShownValue] = useState(value);
  if (value !== null && value !== shownValue) setShownValue(value);
  const isLeaving = value === null && shownValue !== null;

  useEffect(() => {
    if (!isLeaving) return;
    const timeout = window.setTimeout(() => setShownValue(null), leaveMilliseconds);
    return () => window.clearTimeout(timeout);
  }, [isLeaving, leaveMilliseconds]);

  return { shownValue: value ?? shownValue, isLeaving };
}
