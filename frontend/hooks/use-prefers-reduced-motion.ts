"use client";

import { useEffect, useState } from "react";

export const REDUCED_MOTION_MEDIA_QUERY = "(prefers-reduced-motion: reduce)";

function queryReducedMotion(): MediaQueryList | undefined {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return undefined;
  return window.matchMedia(REDUCED_MOTION_MEDIA_QUERY);
}

// Components skip looping motion classes when the user asks for reduced motion.
export function usePrefersReducedMotion(): boolean {
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() => Boolean(queryReducedMotion()?.matches));

  useEffect(() => {
    const query = queryReducedMotion();
    if (!query) return;
    const update = () => setPrefersReducedMotion(query.matches);
    update();
    query.addEventListener?.("change", update);
    return () => query.removeEventListener?.("change", update);
  }, []);

  return prefersReducedMotion;
}
