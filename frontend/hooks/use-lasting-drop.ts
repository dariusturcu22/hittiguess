"use client";

import { useEffect, useState } from "react";

// A short drop or a page change reconnects before this delay and shows nothing.
export const DROP_NOTICE_DELAY_MILLISECONDS = 2_000;

export function useLastingDrop(isDropped: boolean): boolean {
  const [hasWaited, setHasWaited] = useState(false);

  useEffect(() => {
    if (!isDropped) return;
    const delayTimer = setTimeout(() => setHasWaited(true), DROP_NOTICE_DELAY_MILLISECONDS);
    return () => {
      clearTimeout(delayTimer);
      setHasWaited(false);
    };
  }, [isDropped]);

  return isDropped && hasWaited;
}
