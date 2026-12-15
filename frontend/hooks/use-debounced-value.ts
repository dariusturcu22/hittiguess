"use client";

import { useEffect, useState } from "react";

export const SEARCH_DEBOUNCE_MILLISECONDS = 300;

export function useDebouncedValue<TValue>(value: TValue, delayMilliseconds: number): TValue {
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(() => {
    const timeoutId = window.setTimeout(
      () => setDebouncedValue(value),
      delayMilliseconds,
    );
    return () => window.clearTimeout(timeoutId);
  }, [delayMilliseconds, value]);

  return debouncedValue;
}
