import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AUDIO_TEST_LEVEL_THRESHOLD, AUDIO_TEST_REQUIRED_MILLISECONDS } from "@/lib/audio-check";
import { AUDIO_TEST_SAMPLE_INTERVAL_MILLISECONDS, OK_REPORT_INITIAL_RETRY_DELAY_MILLISECONDS } from "./use-audio-share-test";
import { useSessionAudioShare } from "./use-session-audio-share";

const SESSION_ID = 42;
const CAPTURE_ID = "capture-session-tab";
const RATE_LIMIT_STATUS = 429;
const LOUD_AMPLITUDE = AUDIO_TEST_LEVEL_THRESHOLD * 10;
const sharedStream = { id: "shared-screen" } as unknown as MediaStream;

const reportAudioStatusAsyncSpy = vi.fn();

const captureState = vi.hoisted(() => ({
  stream: null as MediaStream | null,
  captureId: null as string | null,
  listeners: new Set<() => void>(),
}));

function setCapture(stream: MediaStream | null, captureId: string | null = stream ? CAPTURE_ID : null) {
  captureState.stream = stream;
  captureState.captureId = captureId;
  captureState.listeners.forEach((listener) => listener());
}

vi.mock("@/hooks/generated/game-session/game-session", () => ({
  useReportAudioStatus: () => ({ mutateAsync: reportAudioStatusAsyncSpy }),
}));

vi.mock("@/lib/song-capture", () => ({
  subscribeSongCapture: (listener: () => void) => {
    captureState.listeners.add(listener);
    return () => captureState.listeners.delete(listener);
  },
  getSongCaptureStream: () => captureState.stream,
  getSongCaptureId: () => captureState.captureId,
  startSongCapture: vi.fn(async () => {
    setCapture(sharedStream, CAPTURE_ID);
    return { stream: sharedStream, errorMessage: null };
  }),
  stopSongCapture: vi.fn(() => setCapture(null, null)),
}));

class MockAnalyser {
  fftSize = 2048;
  connect = vi.fn();
  disconnect = vi.fn();
  getFloatTimeDomainData(samples: Float32Array) {
    samples.fill(LOUD_AMPLITUDE);
  }
}

class MockAudioContext {
  createMediaStreamSource = vi.fn(() => ({ connect: vi.fn(), disconnect: vi.fn() }));
  createAnalyser = vi.fn(() => new MockAnalyser());
  resume = vi.fn(async () => {});
  close = vi.fn(async () => {});
}

describe("useSessionAudioShare", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("AudioContext", MockAudioContext);
    reportAudioStatusAsyncSpy.mockReset();
    reportAudioStatusAsyncSpy.mockResolvedValue(undefined);
    captureState.stream = null;
    captureState.captureId = null;
    captureState.listeners.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("reports nothing from a second tab on the session page when that tab never held capture", () => {
    renderHook(() =>
      useSessionAudioShare({
        sessionId: SESSION_ID,
        isRequiredSharer: true,
        audioStatus: "OK",
        isPausedForCurrentPlayer: false,
        hasSessionEnded: false,
      }),
    );

    expect(reportAudioStatusAsyncSpy).not.toHaveBeenCalled();
  });

  it("reports NOT_SHARED with captureId when a tab that held capture loses it", () => {
    captureState.stream = sharedStream;
    captureState.captureId = CAPTURE_ID;
    renderHook(() =>
      useSessionAudioShare({
        sessionId: SESSION_ID,
        isRequiredSharer: true,
        audioStatus: "OK",
        isPausedForCurrentPlayer: false,
        hasSessionEnded: false,
      }),
    );
    expect(reportAudioStatusAsyncSpy).not.toHaveBeenCalled();

    act(() => setCapture(null));

    expect(reportAudioStatusAsyncSpy).toHaveBeenCalledWith({
      sessionId: SESSION_ID,
      data: { status: "NOT_SHARED", captureId: CAPTURE_ID },
    });
  });

  it("does not report NOT_SHARED again after losing capture and another tab restores OK", () => {
    captureState.stream = sharedStream;
    captureState.captureId = CAPTURE_ID;
    const { rerender } = renderHook(
      ({ audioStatus }: { audioStatus: string }) =>
        useSessionAudioShare({
          sessionId: SESSION_ID,
          isRequiredSharer: true,
          audioStatus,
          isPausedForCurrentPlayer: false,
          hasSessionEnded: false,
        }),
      { initialProps: { audioStatus: "OK" } },
    );

    act(() => setCapture(null));
    expect(reportAudioStatusAsyncSpy).toHaveBeenCalledTimes(1);

    rerender({ audioStatus: "NOT_SHARED" });
    rerender({ audioStatus: "OK" });

    expect(reportAudioStatusAsyncSpy).toHaveBeenCalledTimes(1);
  });

  it("retries a 429 on OK after a paused re-share test passes until the server accepts it", async () => {
    const rateLimitError = { response: { status: RATE_LIMIT_STATUS } };
    let okAttempts = 0;
    reportAudioStatusAsyncSpy.mockImplementation(({ data }: { data: { status: string } }) => {
      if (data.status !== "OK") return Promise.resolve();
      okAttempts += 1;
      if (okAttempts === 1) return Promise.reject(rateLimitError);
      return Promise.resolve();
    });

    const { result } = renderHook(() =>
      useSessionAudioShare({
        sessionId: SESSION_ID,
        isRequiredSharer: true,
        audioStatus: "TESTING",
        isPausedForCurrentPlayer: true,
        hasSessionEnded: false,
      }),
    );

    await act(async () => {
      await result.current.share();
    });
    expect(reportAudioStatusAsyncSpy).toHaveBeenCalledWith({
      sessionId: SESSION_ID,
      data: { status: "TESTING", captureId: CAPTURE_ID },
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUDIO_TEST_REQUIRED_MILLISECONDS + AUDIO_TEST_SAMPLE_INTERVAL_MILLISECONDS);
    });
    expect(okAttempts).toBe(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(OK_REPORT_INITIAL_RETRY_DELAY_MILLISECONDS);
    });
    expect(okAttempts).toBe(2);
    expect(reportAudioStatusAsyncSpy).toHaveBeenLastCalledWith({
      sessionId: SESSION_ID,
      data: { status: "OK", captureId: CAPTURE_ID },
    });
  });
});
