"use client";

import { useLayoutEffect, useRef, useState } from "react";

import styles from "./results.module.css";
import type { ResultsHeadline } from "./results-model";

const MAXIMUM_LINES = 2;
const PIXEL_ROUNDING = 1;

function doesTextFit(measure: HTMLElement): boolean {
  const lineHeight = Number.parseFloat(window.getComputedStyle(measure).lineHeight);
  const fitsWidth = measure.scrollWidth <= measure.clientWidth + PIXEL_ROUNDING;
  const fitsHeight = !(lineHeight > 0) || measure.clientHeight <= lineHeight * MAXIMUM_LINES + PIXEL_ROUNDING;
  return fitsWidth && fitsHeight;
}

export function ResultsTitle({ headline }: { headline: ResultsHeadline }) {
  const measureReference = useRef<HTMLSpanElement>(null);
  const [isTooLong, setIsTooLong] = useState(false);

  useLayoutEffect(() => {
    const measure = measureReference.current;
    if (!measure) return;
    let isMounted = true;
    const update = () => {
      if (isMounted) setIsTooLong(!doesTextFit(measure));
    };
    update();
    void document.fonts?.ready.then(update);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(measure);
    return () => {
      isMounted = false;
      observer?.disconnect();
    };
  }, [headline.text]);

  return (
    <h1 className={styles.title}>
      <span className={styles.titleText} title={headline.text}>{isTooLong && headline.shortText ? headline.shortText : headline.text}</span>
      <span ref={measureReference} aria-hidden="true" data-title-measure={headline.text} className={styles.titleMeasure} />
    </h1>
  );
}
