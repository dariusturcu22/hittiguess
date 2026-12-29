"use client";

import { useEffect } from "react";

const REVEAL_SELECTOR = "[data-reveal]";
const REVEAL_CLASS = "rise";

/**
 * Lets each marked block rise once when it first scrolls into view. A block keeps its place and is
 * never hidden beforehand, so the page reads the same without scripts.
 */
export function LandingReveal() {
  useEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add(REVEAL_CLASS);
        observer.unobserve(entry.target);
      }
    });
    for (const block of document.querySelectorAll(REVEAL_SELECTOR)) {
      const isAlreadySeen = block.getBoundingClientRect().top < window.innerHeight;
      if (!isAlreadySeen) observer.observe(block);
    }
    return () => observer.disconnect();
  }, []);

  return null;
}
