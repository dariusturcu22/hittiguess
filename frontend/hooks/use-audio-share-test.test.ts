import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AUDIO_TEST_LEVEL_THRESHOLD, AUDIO_TEST_REQUIRED_MILLISECONDS, SILENT_SHARE_TIMEOUT_MILLISECONDS, type AudioShareStatus } from "@/lib/audio-check";
import {
  AUDIO_TEST_SAMPLE_INTERVAL_MILLISECONDS,
  OK_REPORT_INITIAL_RETRY_DELAY_MILLISECONDS,
  OK_REPORT_MAX_RETRY_DELAY_MILLISECONDS,
  OK_REPORT_RETRY_BACKOFF_MULTIPLIER,
  useAudioShareTest,
} from "./use-audio-share-test";

const CAPTURE_ID = "capture-session-one";
const SECOND_CAPTURE_ID = "capture-session-two";
const RATE_LIMIT_STATUS = 429;
const CONFLICT_STATUS = 409;
const SUCCEED_ON_ATTEMPT = 3;

const captureState = vi.hoisted(() => ({
  stream: null as MediaStream | null,
  captureId: null as string | null,
  listeners: new Set<() => void>(),
  startResult: { stream: null as MediaStream | null, errorMessage: null as string | null, errorKind: undefined as string | undefined },
}));

function setCapture(stream: MediaStream | null, captureId: string | null = stream ? CAPTURE_ID : null) {
  captureState.stream = stream;
  captureState.captureId = captureId;
  captureState.listeners.forEach((listener) => listener());
}

vi.mock("@/lib/song-capture", () => ({
  subscribeSongCapture: (listener: () => void) => {
    captureState.listeners.add(listener);
    return () => captureState.listeners.delete(listener);
  },
  getSongCaptureStream: () => captureState.stream,
  getSongCaptureId: () => captureState.captureId,
  startSongCapture: vi.fn(async () => {
    if (captureState.startResult.stream) setCapture(captureState.startResult.stream, CAPTURE_ID);
    return captureState.startResult;
  }),
  stopSongCapture: vi.fn(() => setCapture(null, null)),
}));

// The analyser reports whatever amplitude the test sets, as a constant waveform whose
// root mean square equals that amplitude.
let analyserAmplitude = 0;

class MockAnalyser {
  fftSize = 2048;
  connect = vi.fn();
  disconnect = vi.fn();
  getFloatTimeDomainData(samples: Float32Array) {
    samples.fill(analyserAmplitude);
  }
}

class MockAudioContext {
  createMediaStreamSource = vi.fn(() => ({ connect: vi.fn(), disconnect: vi.fn() }));
  createAnalyser = vi.fn(() => new MockAnalyser());
  resume = vi.fn(async () => {});
  close = vi.fn(async () => {});
}

const LOUD_AMPLITUDE = AUDIO_TEST_LEVEL_THRESHOLD * 10;
const QUIET_AMPLITUDE = AUDIO_TEST_LEVEL_THRESHOLD / 4;
const sharedStream = { id: "shared-screen" } as unknown as MediaStream;

function advance(milliseconds: number) {
  act(() => {
    vi.advanceTimersByTime(milliseconds);
  });
}

describe("useAudioShareTest", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("AudioContext", MockAudioContext);
    analyserAmplitude = 0;
    captureState.stream = null;
    captureState.captureId = null;
    captureState.listeners.clear();
    captureState.startResult = { stream: sharedStream, errorMessage: null, errorKind: undefined };
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("reports testing for a new share and passes once the level stays up for half a second", async () => {
    const onStatus = vi.fn();
    const { result } = renderHook(() => useAudioShareTest({ isActive: true, onStatus }));

    await act(async () => {
      await result.current.share();
    });
    expect(onStatus).toHaveBeenLastCalledWith("TESTING", CAPTURE_ID);

    analyserAmplitude = LOUD_AMPLITUDE;
    advance(AUDIO_TEST_REQUIRED_MILLISECONDS - AUDIO_TEST_SAMPLE_INTERVAL_MILLISECONDS);
    expect(result.current.hasPassed).toBe(false);
    expect(result.current.level).toBeCloseTo(LOUD_AMPLITUDE);

    advance(AUDIO_TEST_SAMPLE_INTERVAL_MILLISECONDS * 2);
    expect(result.current.hasPassed).toBe(true);
    expect(onStatus).toHaveBeenLastCalledWith("OK", CAPTURE_ID);
  });

  it("does not pass while the shared audio stays below the threshold, and reports a silent share", async () => {
    const onStatus = vi.fn();
    const { result } = renderHook(() => useAudioShareTest({ isActive: true, onStatus }));
    await act(async () => {
      await result.current.share();
    });

    analyserAmplitude = QUIET_AMPLITUDE;
    advance(SILENT_SHARE_TIMEOUT_MILLISECONDS);

    expect(result.current.hasPassed).toBe(false);
    expect(result.current.isSilent).toBe(true);
    expect(onStatus).toHaveBeenLastCalledWith("FAILED", CAPTURE_ID);
  });

  it("starts the half second over after a dip", async () => {
    const onStatus = vi.fn();
    const { result } = renderHook(() => useAudioShareTest({ isActive: true, onStatus }));
    await act(async () => {
      await result.current.share();
    });

    analyserAmplitude = LOUD_AMPLITUDE;
    advance(AUDIO_TEST_REQUIRED_MILLISECONDS / 2);
    analyserAmplitude = 0;
    advance(AUDIO_TEST_SAMPLE_INTERVAL_MILLISECONDS);
    analyserAmplitude = LOUD_AMPLITUDE;
    advance(AUDIO_TEST_REQUIRED_MILLISECONDS / 2);

    expect(result.current.hasPassed).toBe(false);
  });

  it("fails at once for a share without an audio track", async () => {
    captureState.startResult = { stream: null, errorMessage: "Chrome shared no audio.", errorKind: "no-audio-track" };
    const onStatus = vi.fn();
    const { result } = renderHook(() => useAudioShareTest({ isActive: true, onStatus }));

    await act(async () => {
      await result.current.share();
    });

    expect(onStatus).toHaveBeenCalledExactlyOnceWith("FAILED");
    expect(result.current.isCapturing).toBe(false);
    expect(result.current.shareErrorKind).toBe("no-audio-track");
  });

  it("leaves a cancelled picker unreported", async () => {
    captureState.startResult = { stream: null, errorMessage: "The audio share was cancelled. Try again.", errorKind: "cancelled" };
    const onStatus = vi.fn();
    const { result } = renderHook(() => useAudioShareTest({ isActive: true, onStatus }));

    await act(async () => {
      await result.current.share();
    });

    expect(onStatus).not.toHaveBeenCalled();
    expect(result.current.shareErrorMessage).toContain("cancelled");
  });

  it("reports a share that stops", async () => {
    const onStatus = vi.fn();
    const { result } = renderHook(() => useAudioShareTest({ isActive: true, onStatus }));
    await act(async () => {
      await result.current.share();
    });

    act(() => setCapture(null));

    expect(onStatus).toHaveBeenLastCalledWith("NOT_SHARED", CAPTURE_ID);
  });

  it("does not test again a share the server already holds as passed", () => {
    captureState.stream = sharedStream;
    const onStatus = vi.fn();
    const { result } = renderHook(() => useAudioShareTest({ isActive: true, isAlreadyPassed: true, onStatus }));

    advance(SILENT_SHARE_TIMEOUT_MILLISECONDS);

    expect(result.current.hasPassed).toBe(true);
    expect(onStatus).not.toHaveBeenCalled();
  });

  it("reports nothing while inactive", async () => {
    const onStatus = vi.fn();
    const { result } = renderHook(() => useAudioShareTest({ isActive: false, onStatus }));
    await act(async () => {
      await result.current.share();
    });
    analyserAmplitude = LOUD_AMPLITUDE;
    advance(SILENT_SHARE_TIMEOUT_MILLISECONDS);

    expect(onStatus).not.toHaveBeenCalled();
  });

  it("retries an OK report after HTTP 429 with exponential backoff until it succeeds", async () => {
    const rateLimitError = { response: { status: RATE_LIMIT_STATUS } };
    let okAttempts = 0;
    const onStatus = vi.fn((status: string) => {
      if (status !== "OK") return Promise.resolve();
      okAttempts += 1;
      if (okAttempts < SUCCEED_ON_ATTEMPT) return Promise.reject(rateLimitError);
      return Promise.resolve();
    });
    const { result } = renderHook(() => useAudioShareTest({ isActive: true, serverStatus: "TESTING", onStatus }));
    await act(async () => {
      await result.current.share();
    });

    analyserAmplitude = LOUD_AMPLITUDE;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUDIO_TEST_REQUIRED_MILLISECONDS + AUDIO_TEST_SAMPLE_INTERVAL_MILLISECONDS);
    });
    expect(okAttempts).toBe(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(OK_REPORT_INITIAL_RETRY_DELAY_MILLISECONDS);
    });
    expect(okAttempts).toBe(2);

    const secondRetryDelay = Math.min(
      OK_REPORT_INITIAL_RETRY_DELAY_MILLISECONDS * OK_REPORT_RETRY_BACKOFF_MULTIPLIER,
      OK_REPORT_MAX_RETRY_DELAY_MILLISECONDS,
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(secondRetryDelay);
    });
    expect(okAttempts).toBe(3);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(OK_REPORT_MAX_RETRY_DELAY_MILLISECONDS * 2);
    });
    expect(okAttempts).toBe(3);
  });

  it("stops retrying OK once the server moves out of TESTING", async () => {
    const rateLimitError = { response: { status: RATE_LIMIT_STATUS } };
    let okAttempts = 0;
    const onStatus = vi.fn((status: string) => {
      if (status !== "OK") return Promise.resolve();
      okAttempts += 1;
      return Promise.reject(rateLimitError);
    });
    const { result, rerender } = renderHook(
      ({ serverStatus }: { serverStatus: AudioShareStatus }) =>
        useAudioShareTest({ isActive: true, serverStatus, onStatus }),
      { initialProps: { serverStatus: "TESTING" as AudioShareStatus } },
    );
    await act(async () => {
      await result.current.share();
    });

    analyserAmplitude = LOUD_AMPLITUDE;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUDIO_TEST_REQUIRED_MILLISECONDS + AUDIO_TEST_SAMPLE_INTERVAL_MILLISECONDS);
    });
    expect(okAttempts).toBe(1);

    rerender({ serverStatus: "NOT_SHARED" });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(OK_REPORT_MAX_RETRY_DELAY_MILLISECONDS * 2);
    });
    expect(okAttempts).toBe(1);

    act(() => setCapture({ id: "second-shared-screen" } as unknown as MediaStream, SECOND_CAPTURE_ID));
    rerender({ serverStatus: "TESTING" });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUDIO_TEST_REQUIRED_MILLISECONDS + AUDIO_TEST_SAMPLE_INTERVAL_MILLISECONDS);
    });
    expect(okAttempts).toBe(2);

    rerender({ serverStatus: "OK" });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(OK_REPORT_MAX_RETRY_DELAY_MILLISECONDS * 2);
    });
    expect(okAttempts).toBe(2);
  });

  it("stops retrying OK when capture stops or the hook becomes inactive", async () => {
    const rateLimitError = { response: { status: RATE_LIMIT_STATUS } };
    let okAttempts = 0;
    const onStatus = vi.fn((status: string) => {
      if (status !== "OK") return Promise.resolve();
      okAttempts += 1;
      return Promise.reject(rateLimitError);
    });
    const { result, rerender } = renderHook(
      ({ isActive }: { isActive: boolean }) =>
        useAudioShareTest({ isActive, serverStatus: "TESTING", onStatus }),
      { initialProps: { isActive: true } },
    );
    await act(async () => {
      await result.current.share();
    });

    analyserAmplitude = LOUD_AMPLITUDE;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUDIO_TEST_REQUIRED_MILLISECONDS + AUDIO_TEST_SAMPLE_INTERVAL_MILLISECONDS);
    });
    expect(okAttempts).toBe(1);

    act(() => setCapture(null));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(OK_REPORT_MAX_RETRY_DELAY_MILLISECONDS * 2);
    });
    expect(okAttempts).toBe(1);

    act(() => setCapture({ id: "second-shared-screen" } as unknown as MediaStream, SECOND_CAPTURE_ID));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUDIO_TEST_REQUIRED_MILLISECONDS + AUDIO_TEST_SAMPLE_INTERVAL_MILLISECONDS);
    });
    expect(okAttempts).toBe(2);

    rerender({ isActive: false });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(OK_REPORT_MAX_RETRY_DELAY_MILLISECONDS * 2);
    });
    expect(okAttempts).toBe(2);
  });

  it("does not retry OK on a 409 conflict", async () => {
    const conflictError = { response: { status: CONFLICT_STATUS } };
    let okAttempts = 0;
    const onStatus = vi.fn((status: string) => {
      if (status !== "OK") return Promise.resolve();
      okAttempts += 1;
      return Promise.reject(conflictError);
    });
    const { result } = renderHook(() => useAudioShareTest({ isActive: true, serverStatus: "TESTING", onStatus }));
    await act(async () => {
      await result.current.share();
    });

    analyserAmplitude = LOUD_AMPLITUDE;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUDIO_TEST_REQUIRED_MILLISECONDS + AUDIO_TEST_SAMPLE_INTERVAL_MILLISECONDS);
    });
    expect(okAttempts).toBe(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(OK_REPORT_MAX_RETRY_DELAY_MILLISECONDS * 2);
    });
    expect(okAttempts).toBe(1);
  });
});
