"use client";

import { useEffect, useState } from "react";

const BAR_COUNT = 5;
const MIN_BAR_HEIGHT_PERCENT = 30;
const MAX_BAR_HEIGHT_PERCENT = 100;
const MIN_BAR_DURATION_MS = 900;
const MAX_BAR_DURATION_MS = 2100;

interface WaveformBar {
  heightPercent: number;
  durationMs: number;
  delayMs: number;
}

function randomWaveformBars(): WaveformBar[] {
  return Array.from({ length: BAR_COUNT }, () => ({
    heightPercent: MIN_BAR_HEIGHT_PERCENT + Math.random() * (MAX_BAR_HEIGHT_PERCENT - MIN_BAR_HEIGHT_PERCENT),
    durationMs: MIN_BAR_DURATION_MS + Math.random() * (MAX_BAR_DURATION_MS - MIN_BAR_DURATION_MS),
    delayMs: -Math.random() * MAX_BAR_DURATION_MS,
  }));
}

const STATIC_BAR_HEIGHTS_PERCENT = [40, 85, 60, 100, 50];

const STATIC_BARS: WaveformBar[] = STATIC_BAR_HEIGHTS_PERCENT.map((heightPercent) => ({
  heightPercent,
  durationMs: MAX_BAR_DURATION_MS,
  delayMs: 0,
}));

type LogoBarsProps = {
  barWidthPx?: number;
  colorClassName?: string;
  containerClassName?: string;
  animated?: boolean;
};

export const LogoBars = ({
  barWidthPx = 5,
  colorClassName = "bg-[#499f36] dark:bg-[#a6e3a1]",
  containerClassName = "h-6",
  animated = true,
}: LogoBarsProps = {}) => {
  const [bars, setBars] = useState<WaveformBar[]>(STATIC_BARS);

  useEffect(() => {
    // Randomize after mount to avoid SSR hydration mismatch.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (animated) setBars(randomWaveformBars());
  }, [animated]);

  return (
    <div className={`flex items-center gap-[3px] shrink-0 ${containerClassName}`}>
      {bars.map((bar, index) => (
        <span
          key={index}
          className={`origin-center rounded-full ${animated ? "animate-waveform-bar" : ""} ${colorClassName}`}
          style={{
            width: `${barWidthPx}px`,
            height: `${bar.heightPercent}%`,
            animationDuration: animated ? `${bar.durationMs}ms` : undefined,
            animationDelay: animated ? `${bar.delayMs}ms` : undefined,
          }}
        />
      ))}
    </div>
  );
};

type LogoIconProps = {
  size?: "default" | "lg";
};

export const LogoIcon = ({ size = "default" }: LogoIconProps = {}) => {
  const wordmarkSizeClassName = size === "lg" ? "text-[26px]" : "text-lg";

  return (
    <div className="flex items-center gap-2">
      <LogoBars />
      <span
        className={`font-wordmark font-extrabold ${wordmarkSizeClassName} text-foreground`}
      >
        hittiguess
      </span>
    </div>
  );
};
