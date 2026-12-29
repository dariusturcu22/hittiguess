"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

export const VISUALIZER_BAND_COUNT = 5;
export const SILENCE_FLOOR_LEVEL = 0;

const FFT_SIZE = 2048;
const SMOOTHING_TIME_CONSTANT = 0.3;
const MINIMUM_DECIBELS = -90;
const MAXIMUM_DECIBELS = -10;
const LOWEST_BAND_FREQUENCY_HZ = 40;
const HIGHEST_BAND_FREQUENCY_HZ = 16000;
const POWER_DECIBEL_DIVISOR = 10;
const QUIET_BAND_DECIBELS = -75;
// A band moves between its own recent low and high, so a steady loud sound does not hide the beat.
const SMALLEST_RANGE_DECIBELS = 12;
const RANGE_DRIFT_DECIBELS_PER_MILLISECOND = 0.004;
const ATTACK_MILLISECONDS = 15;
const RELEASE_MILLISECONDS = 110;
const LONGEST_FRAME_MILLISECONDS = 100;
const WAKE_EVENTS = ["pointerdown", "keydown", "touchend"] as const;
const MINIMUM_LEVEL = 0;
const MAXIMUM_LEVEL = 1;
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

interface AudioContextWindow extends Window {
  webkitAudioContext?: typeof AudioContext;
}

function silentLevels(): number[] {
  return Array.from({ length: VISUALIZER_BAND_COUNT }, () => SILENCE_FLOOR_LEVEL);
}

function clampLevel(level: number): number {
  return Math.min(MAXIMUM_LEVEL, Math.max(MINIMUM_LEVEL, level));
}

function boundedBinIndex(frequencyHertz: number, binWidthHertz: number, binCount: number): number {
  const binIndex = Math.round(frequencyHertz / binWidthHertz);
  return Math.min(binCount - 1, Math.max(0, binIndex));
}

function isSilentSpectrum(frequencyData: Float32Array): boolean {
  for (const decibels of frequencyData) {
    if (decibels > MINIMUM_DECIBELS) return false;
  }
  return true;
}

// Log-spaced band edges in Hz, clamped to the sample-rate Nyquist frequency.
export function bandFrequencyEdges(sampleRate: number): number[] {
  const nyquistFrequency = Math.max(sampleRate / 2, LOWEST_BAND_FREQUENCY_HZ);
  const highestFrequency = Math.min(HIGHEST_BAND_FREQUENCY_HZ, nyquistFrequency);
  const lowestFrequency = Math.min(LOWEST_BAND_FREQUENCY_HZ, highestFrequency);
  const octaveSpan = Math.log2(highestFrequency / lowestFrequency);
  return Array.from(
    { length: VISUALIZER_BAND_COUNT + 1 },
    (_, edgeIndex) => lowestFrequency * 2 ** ((octaveSpan * edgeIndex) / VISUALIZER_BAND_COUNT),
  );
}

interface BandState {
  level: number;
  lowDecibels: number;
  highDecibels: number;
}

export interface BandFollower {
  follow(frequencyData: Float32Array, elapsedMilliseconds: number): number[];
}

function bandDecibels(frequencyData: Float32Array, firstBinIndex: number, lastBinIndex: number): number {
  let power = 0;
  for (let binIndex = firstBinIndex; binIndex <= lastBinIndex; binIndex += 1) {
    power += POWER_DECIBEL_DIVISOR ** (frequencyData[binIndex] / POWER_DECIBEL_DIVISOR);
  }
  return POWER_DECIBEL_DIVISOR * Math.log10(power);
}

function nextBandState(previous: BandState | undefined, decibels: number, elapsedMilliseconds: number): BandState {
  const drift = RANGE_DRIFT_DECIBELS_PER_MILLISECOND * elapsedMilliseconds;
  const isQuiet = decibels <= QUIET_BAND_DECIBELS || !Number.isFinite(decibels);
  const heardDecibels = isQuiet ? QUIET_BAND_DECIBELS : decibels;
  const highDecibels = previous ? Math.max(heardDecibels, previous.highDecibels - drift) : heardDecibels;
  const lowDecibels = previous ? Math.min(heardDecibels, previous.lowDecibels + drift) : heardDecibels;
  const range = Math.max(SMALLEST_RANGE_DECIBELS, highDecibels - lowDecibels);
  const rangeFloor = (highDecibels + lowDecibels - range) / 2;
  const targetLevel = isQuiet ? SILENCE_FLOOR_LEVEL : clampLevel((heardDecibels - rangeFloor) / range);
  const previousLevel = previous?.level ?? SILENCE_FLOOR_LEVEL;
  const reactionMilliseconds = targetLevel > previousLevel ? ATTACK_MILLISECONDS : RELEASE_MILLISECONDS;
  const level = previousLevel + (targetLevel - previousLevel) * (1 - Math.exp(-elapsedMilliseconds / reactionMilliseconds));
  return { level, lowDecibels, highDecibels };
}

// Turns each spectrum into one 0..1 level per band. The time since the last frame sets the speed,
// so the bars move the same on a 60 Hz and a 120 Hz screen.
export function createBandFollower(sampleRate: number): BandFollower {
  const edges = bandFrequencyEdges(sampleRate);
  let bandStates: BandState[] = [];
  return {
    follow(frequencyData, elapsedMilliseconds) {
      if (frequencyData.length === 0 || isSilentSpectrum(frequencyData)) {
        bandStates = [];
        return silentLevels();
      }
      const frameMilliseconds = Math.min(LONGEST_FRAME_MILLISECONDS, elapsedMilliseconds);
      const binWidthHertz = sampleRate / 2 / frequencyData.length;
      bandStates = Array.from({ length: VISUALIZER_BAND_COUNT }, (_, bandIndex) => {
        const firstBinIndex = boundedBinIndex(edges[bandIndex], binWidthHertz, frequencyData.length);
        const lastBinIndex = Math.max(firstBinIndex, boundedBinIndex(edges[bandIndex + 1], binWidthHertz, frequencyData.length) - 1);
        return nextBandState(bandStates.at(bandIndex), bandDecibels(frequencyData, firstBinIndex, lastBinIndex), frameMilliseconds);
      });
      return bandStates.map((bandState) => bandState.level);
    },
  };
}

function canReadMediaQuery(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function";
}

function readPrefersReducedMotion(): boolean {
  return canReadMediaQuery() && window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function subscribeToPrefersReducedMotion(onChange: () => void): () => void {
  if (!canReadMediaQuery()) return () => {};
  const mediaQuery = window.matchMedia(REDUCED_MOTION_QUERY);
  mediaQuery.addEventListener("change", onChange);
  return () => mediaQuery.removeEventListener("change", onChange);
}

export interface AudioLevelsSource {
  getLevels(): number[];
  subscribe(listener: () => void): () => void;
}

interface MutableAudioLevelsSource extends AudioLevelsSource {
  setLevels(levels: number[]): void;
}

function createAudioLevelsSource(): MutableAudioLevelsSource {
  let currentLevels = silentLevels();
  const listeners = new Set<() => void>();
  return {
    getLevels: () => currentLevels,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setLevels(levels) {
      currentLevels = levels;
      for (const listener of Array.from(listeners)) listener();
    },
  };
}

export function useAudioLevels(stream: MediaStream | null): AudioLevelsSource {
  const [levelsSource] = useState(createAudioLevelsSource);
  const prefersReducedMotion = useSyncExternalStore(subscribeToPrefersReducedMotion, readPrefersReducedMotion, readPrefersReducedMotion);

  useEffect(() => {
    levelsSource.setLevels(silentLevels());
    if (!stream || prefersReducedMotion) {
      return;
    }
    const Context = window.AudioContext ?? (window as AudioContextWindow).webkitAudioContext;
    if (!Context) {
      return;
    }
    const context = new Context();
    let source: MediaStreamAudioSourceNode;
    try {
      source = context.createMediaStreamSource(stream);
    } catch {
      void context.close().catch(() => {});
      return;
    }
    const analyser = context.createAnalyser();
    analyser.fftSize = FFT_SIZE;
    analyser.smoothingTimeConstant = SMOOTHING_TIME_CONSTANT;
    analyser.minDecibels = MINIMUM_DECIBELS;
    analyser.maxDecibels = MAXIMUM_DECIBELS;
    source.connect(analyser);
    // A browser can hold the audio context until a tap, and a phone can pause it in the background.
    const wakeContext = () => {
      if (context.state !== "running") void context.resume().catch(() => {});
    };
    wakeContext();
    WAKE_EVENTS.forEach((eventName) => window.addEventListener(eventName, wakeContext));
    document.addEventListener("visibilitychange", wakeContext);
    const frequencyData = new Float32Array(analyser.frequencyBinCount);
    const bandFollower = createBandFollower(context.sampleRate);
    let lastFrameAt = performance.now();
    let frameReference = requestAnimationFrame(function readLevels() {
      const frameAt = performance.now();
      analyser.getFloatFrequencyData(frequencyData);
      levelsSource.setLevels(bandFollower.follow(frequencyData, frameAt - lastFrameAt));
      lastFrameAt = frameAt;
      frameReference = requestAnimationFrame(readLevels);
    });

    return () => {
      cancelAnimationFrame(frameReference);
      WAKE_EVENTS.forEach((eventName) => window.removeEventListener(eventName, wakeContext));
      document.removeEventListener("visibilitychange", wakeContext);
      source.disconnect();
      analyser.disconnect();
      void context.close().catch(() => {});
    };
  }, [levelsSource, stream, prefersReducedMotion]);

  return levelsSource;
}
