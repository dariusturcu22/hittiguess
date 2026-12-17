"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, type CSSProperties } from "react";

import { fitFontSize } from "@/lib/gameplay-layout";

// A safety floor far below any realistic text, so that long text shrinks and is never cut off.
const MINIMUM_FONT_PIXELS = 4;

const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

interface FitTextProps {
  text: string;
  className?: string;
  style?: CSSProperties;
}

// Centers the text in the box its parent gives it. The text starts at the box's own font size
// and shrinks until all of it fits. A word breaks only when no size keeps it whole.
export function FitText({ text, className = "", style }: FitTextProps) {
  const areaReference = useRef<HTMLDivElement>(null);
  const textReference = useRef<HTMLSpanElement>(null);

  const fit = useCallback(() => {
    const area = areaReference.current;
    const textElement = textReference.current;
    if (!area || !textElement) return;
    textElement.style.fontSize = "";
    textElement.style.overflowWrap = "normal";
    const areaHeight = area.clientHeight;
    const areaWidth = area.clientWidth;
    const defaultSize = Number.parseFloat(window.getComputedStyle(area).fontSize);
    if (areaHeight <= 0 || areaWidth <= 0 || !Number.isFinite(defaultSize)) return;
    const fits = (candidateSize: number) => {
      textElement.style.fontSize = `${candidateSize}px`;
      return textElement.scrollHeight <= areaHeight && textElement.scrollWidth <= textElement.clientWidth;
    };
    let size = fitFontSize(defaultSize, MINIMUM_FONT_PIXELS, fits);
    if (!fits(size)) {
      textElement.style.overflowWrap = "anywhere";
      size = fitFontSize(defaultSize, MINIMUM_FONT_PIXELS, fits);
    }
    textElement.style.fontSize = `${size}px`;
  }, []);

  useBrowserLayoutEffect(() => {
    fit();
  }, [fit, text]);

  useEffect(() => {
    const area = areaReference.current;
    if (!area) return;
    const resizeObserver = new ResizeObserver(fit);
    resizeObserver.observe(area);
    // Web fonts change the text metrics once they load, after the first fit.
    let isCancelled = false;
    void document.fonts?.ready.then(() => {
      if (!isCancelled) fit();
    });
    return () => {
      isCancelled = true;
      resizeObserver.disconnect();
    };
  }, [fit]);

  return <div ref={areaReference} style={style} className={`flex min-h-0 flex-col justify-center ${className}`}>
    <span ref={textReference} className="block w-full">{text}</span>
  </div>;
}
