import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SILENCE_FLOOR_LEVEL, VISUALIZER_BAND_COUNT, bandFrequencyEdges, createBandFollower, useAudioLevels, type BandFollower } from "./use-audio-levels";

const SAMPLE_RATE_HERTZ = 44100;
const FFT_SIZE = 2048;
const FREQUENCY_BIN_COUNT = FFT_SIZE / 2;
const SILENT_DECIBELS = Number.NEGATIVE_INFINITY;
const FLAT_SPECTRUM_DECIBELS = -60;
const LOUD_DECIBELS = -10;
const FULL_LEVEL = 1;
const LOWEST_BAND_INDEX = 0;
const HIGHEST_BAND_INDEX = VISUALIZER_BAND_COUNT - 1;
const SETTLE_FRAME_COUNT = 200;
const FRAME_MILLISECONDS = 16;
const MUSIC_DECIBELS = -50;
const BEAT_DECIBELS = -38;
const BEAT_FRAME_COUNT = 3;
const REST_FRAME_COUNT = 20;
const CLEAR_SWING = 0.6;
const MOST_OF_A_BEAT = 0.8;
const RATIO_PRECISION = 5;

function flatSpectrum(decibels: number): Float32Array {
  return new Float32Array(FREQUENCY_BIN_COUNT).fill(decibels);
}

function silenceLevels(): number[] {
  return new Array(VISUALIZER_BAND_COUNT).fill(SILENCE_FLOOR_LEVEL);
}

function frequencyBinIndex(frequencyHertz: number): number {
  const binWidthHertz = SAMPLE_RATE_HERTZ / 2 / FREQUENCY_BIN_COUNT;
  return Math.round(frequencyHertz / binWidthHertz);
}

function spectrumWithBand(spectrum: Float32Array, lowEdgeHertz: number, highEdgeHertz: number): Float32Array {
  const firstBinIndex = frequencyBinIndex(lowEdgeHertz);
  const lastBinIndex = frequencyBinIndex(highEdgeHertz) - 1;
  for (let binIndex = firstBinIndex; binIndex <= lastBinIndex; binIndex += 1) {
    spectrum[binIndex] = LOUD_DECIBELS;
  }
  return spectrum;
}

describe("bandFrequencyEdges", () => {
  it("uses five bands from 40 Hz to 16 kHz", () => {
    const EXPECTED_BAND_COUNT = 5;
    const LOWEST_BAND_FREQUENCY_HZ = 40;
    const HIGHEST_BAND_FREQUENCY_HZ = 16000;
    const edges = bandFrequencyEdges(SAMPLE_RATE_HERTZ);

    expect(VISUALIZER_BAND_COUNT).toBe(EXPECTED_BAND_COUNT);
    expect(edges[LOWEST_BAND_INDEX]).toBeCloseTo(LOWEST_BAND_FREQUENCY_HZ, RATIO_PRECISION);
    expect(edges.at(-1)).toBeCloseTo(HIGHEST_BAND_FREQUENCY_HZ, RATIO_PRECISION);
  });

  it("spaces the bands logarithmically, so low bands cover narrower ranges", () => {
    const edges = bandFrequencyEdges(SAMPLE_RATE_HERTZ);
    expect(edges).toHaveLength(VISUALIZER_BAND_COUNT + 1);

    const bandWidths = edges.slice(1).map((highEdgeHertz, edgeIndex) => highEdgeHertz - edges[edgeIndex]);
    bandWidths.forEach((bandWidth, bandIndex) => {
      if (bandIndex === LOWEST_BAND_INDEX) return;
      expect(bandWidth).toBeGreaterThan(bandWidths[bandIndex - 1]);
    });

    const edgeRatios = edges.slice(1).map((highEdgeHertz, edgeIndex) => highEdgeHertz / edges[edgeIndex]);
    edgeRatios.forEach((edgeRatio) => expect(edgeRatio).toBeCloseTo(edgeRatios[LOWEST_BAND_INDEX], RATIO_PRECISION));
  });
});

function followFor(follower: BandFollower, spectrum: Float32Array, frameCount: number, frameMilliseconds = FRAME_MILLISECONDS): number[] {
  let levels = silenceLevels();
  for (let frameIndex = 0; frameIndex < frameCount; frameIndex += 1) levels = follower.follow(spectrum, frameMilliseconds);
  return levels;
}

describe("createBandFollower", () => {
  it("returns one bounded level per band", () => {
    const levels = followFor(createBandFollower(SAMPLE_RATE_HERTZ), flatSpectrum(FLAT_SPECTRUM_DECIBELS), SETTLE_FRAME_COUNT);

    expect(levels).toHaveLength(VISUALIZER_BAND_COUNT);
    levels.forEach((level) => {
      expect(level).toBeGreaterThanOrEqual(SILENCE_FLOOR_LEVEL);
      expect(level).toBeLessThanOrEqual(FULL_LEVEL);
    });
  });

  it("swings over most of the height for a beat that is only a little louder than the music", () => {
    const follower = createBandFollower(SAMPLE_RATE_HERTZ);
    followFor(follower, flatSpectrum(MUSIC_DECIBELS), SETTLE_FRAME_COUNT);
    const beatLevels = followFor(follower, flatSpectrum(BEAT_DECIBELS), BEAT_FRAME_COUNT);
    const restLevels = followFor(follower, flatSpectrum(MUSIC_DECIBELS), REST_FRAME_COUNT);

    beatLevels.forEach((beatLevel, bandIndex) => expect(beatLevel - restLevels[bandIndex]).toBeGreaterThan(CLEAR_SWING));
  });

  it("reaches most of a beat within three frames", () => {
    const follower = createBandFollower(SAMPLE_RATE_HERTZ);
    followFor(follower, flatSpectrum(MUSIC_DECIBELS), SETTLE_FRAME_COUNT);

    followFor(follower, flatSpectrum(BEAT_DECIBELS), BEAT_FRAME_COUNT).forEach((level) => expect(level).toBeGreaterThan(MOST_OF_A_BEAT));
  });

  it("moves the same on a fast and a slow screen", () => {
    const slowScreen = followFor(createBandFollower(SAMPLE_RATE_HERTZ), flatSpectrum(MUSIC_DECIBELS), BEAT_FRAME_COUNT);
    const fastScreen = followFor(createBandFollower(SAMPLE_RATE_HERTZ), flatSpectrum(MUSIC_DECIBELS), BEAT_FRAME_COUNT * 2, FRAME_MILLISECONDS / 2);

    slowScreen.forEach((level, bandIndex) => expect(fastScreen[bandIndex]).toBeCloseTo(level, RATIO_PRECISION));
  });

  it("rests at the silence floor when the spectrum is silent", () => {
    const follower = createBandFollower(SAMPLE_RATE_HERTZ);
    followFor(follower, flatSpectrum(LOUD_DECIBELS), SETTLE_FRAME_COUNT);

    expect(follower.follow(flatSpectrum(SILENT_DECIBELS), FRAME_MILLISECONDS)).toEqual(silenceLevels());
  });

  it("maps the lowest band to the low frequencies and the highest band to the top", () => {
    const edges = bandFrequencyEdges(SAMPLE_RATE_HERTZ);
    const [lowestEdge, secondEdge] = edges;
    const lowLevels = createBandFollower(SAMPLE_RATE_HERTZ).follow(spectrumWithBand(flatSpectrum(SILENT_DECIBELS), lowestEdge, secondEdge), FRAME_MILLISECONDS);
    const highLevels = createBandFollower(SAMPLE_RATE_HERTZ).follow(
      spectrumWithBand(flatSpectrum(SILENT_DECIBELS), edges[HIGHEST_BAND_INDEX], edges[HIGHEST_BAND_INDEX + 1]),
      FRAME_MILLISECONDS,
    );

    expect(lowLevels[LOWEST_BAND_INDEX]).toBeGreaterThan(SILENCE_FLOOR_LEVEL);
    expect(lowLevels[HIGHEST_BAND_INDEX]).toBe(SILENCE_FLOOR_LEVEL);
    expect(highLevels[HIGHEST_BAND_INDEX]).toBeGreaterThan(SILENCE_FLOOR_LEVEL);
    expect(highLevels[LOWEST_BAND_INDEX]).toBe(SILENCE_FLOOR_LEVEL);
  });
});

describe("useAudioLevels wiring", () => {
  it("feeds only the given stream into the analyser and never to the speaker output", () => {
    const speakerOutput = { speakerOutput: true };
    const analyser = { fftSize: 0, smoothingTimeConstant: 0, minDecibels: 0, maxDecibels: 0, frequencyBinCount: 4, getFloatFrequencyData: vi.fn(), disconnect: vi.fn() };
    const source = { connect: vi.fn(), disconnect: vi.fn() };
    const createMediaStreamSource = vi.fn(() => source);
    class FakeAudioContext {
      destination = speakerOutput;
      sampleRate = SAMPLE_RATE_HERTZ;
      createMediaStreamSource = createMediaStreamSource;
      createAnalyser = () => analyser;
      resume = () => Promise.resolve();
      close = () => Promise.resolve();
    }
    vi.stubGlobal("AudioContext", FakeAudioContext);
    const songStream = {} as MediaStream;

    renderHook(() => useAudioLevels(songStream));

    expect(createMediaStreamSource).toHaveBeenCalledTimes(1);
    expect(createMediaStreamSource).toHaveBeenCalledWith(songStream);
    expect(source.connect).toHaveBeenCalledTimes(1);
    expect(source.connect).toHaveBeenCalledWith(analyser);
    expect(source.connect).not.toHaveBeenCalledWith(speakerOutput);
    vi.unstubAllGlobals();
  });

  it("wakes a held audio context on the next tap", () => {
    const resume = vi.fn(() => Promise.resolve());
    class HeldAudioContext {
      state = "suspended";
      sampleRate = SAMPLE_RATE_HERTZ;
      createMediaStreamSource = () => ({ connect: vi.fn(), disconnect: vi.fn() });
      createAnalyser = () => ({ frequencyBinCount: 4, getFloatFrequencyData: vi.fn(), disconnect: vi.fn() });
      resume = resume;
      close = () => Promise.resolve();
    }
    vi.stubGlobal("AudioContext", HeldAudioContext);
    const songStream = {} as MediaStream;
    const view = renderHook(() => useAudioLevels(songStream));
    resume.mockClear();

    window.dispatchEvent(new Event("pointerdown"));
    expect(resume).toHaveBeenCalledTimes(1);

    view.unmount();
    window.dispatchEvent(new Event("pointerdown"));
    expect(resume).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});
