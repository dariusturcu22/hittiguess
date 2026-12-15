"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import {
  advanceAudioTest,
  CANNOT_SHARE_STATUS,
  FAILED_STATUS,
  INITIAL_AUDIO_TEST_STATE,
  NOT_SHARED_STATUS,
  OK_STATUS,
  rootMeanSquare,
  SILENT_SHARE_TIMEOUT_MILLISECONDS,
  TESTING_STATUS,
  type AudioShareStatus,
  type ReportableAudioShareStatus,
} from "@/lib/audio-check";
import { getSongCaptureId, getSongCaptureStream, startSongCapture, stopSongCapture, subscribeSongCapture, type SongCaptureErrorKind } from "@/lib/song-capture";

export const AUDIO_TEST_SAMPLE_INTERVAL_MILLISECONDS = 50;
export const OK_REPORT_INITIAL_RETRY_DELAY_MILLISECONDS = 1_000;
export const OK_REPORT_MAX_RETRY_DELAY_MILLISECONDS = 8_000;
export const OK_REPORT_RETRY_BACKOFF_MULTIPLIER = 2;
const HTTP_TOO_MANY_REQUESTS = 429;
const HTTP_REQUEST_TIMEOUT = 408;
const HTTP_SERVER_ERROR_MINIMUM = 500;
const ANALYSER_FFT_SIZE = 2048;

interface AudioContextWindow extends Window {
  webkitAudioContext?: typeof AudioContext;
}

export interface AudioShareTestOptions {
  isActive: boolean;
  // Skip re-testing when the server already recorded this share as passed.
  isAlreadyPassed?: boolean;
  serverStatus?: AudioShareStatus;
  onStatus: (status: ReportableAudioShareStatus, captureId?: string) => void | Promise<unknown>;
}

export interface AudioShareTest {
  isCapturing: boolean;
  level: number;
  hasPassed: boolean;
  isSilent: boolean;
  shareErrorMessage: string | null;
  shareErrorKind: SongCaptureErrorKind | null;
  // Must run directly from a click to preserve getDisplayMedia user activation.
  share: () => Promise<void>;
  changeSharedScreen: () => Promise<void>;
}

function extractHttpStatus(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const candidate = error as { response?: { status?: unknown }; status?: unknown };
  if (typeof candidate.response?.status === "number") return candidate.response.status;
  if (typeof candidate.status === "number") return candidate.status;
  return undefined;
}

function isRetryableStatusError(error: unknown): boolean {
  const status = extractHttpStatus(error);
  if (status === undefined) return true;
  return status === HTTP_TOO_MANY_REQUESTS || status === HTTP_REQUEST_TIMEOUT || status >= HTTP_SERVER_ERROR_MINIMUM;
}

function hasServerMovedOutOfTesting(currentServerStatus: AudioShareStatus | undefined, hasObservedTesting: boolean): boolean {
  if (currentServerStatus === OK_STATUS || currentServerStatus === CANNOT_SHARE_STATUS) return true;
  return hasObservedTesting && currentServerStatus !== TESTING_STATUS;
}

export function useAudioShareTest({ isActive, isAlreadyPassed = false, serverStatus, onStatus }: AudioShareTestOptions): AudioShareTest {
  const captureStream = useSyncExternalStore(subscribeSongCapture, getSongCaptureStream, () => null);
  const captureId = useSyncExternalStore(subscribeSongCapture, getSongCaptureId, () => null);
  const [level, setLevel] = useState(0);
  const [passedStream, setPassedStream] = useState<MediaStream | null>(() => (isAlreadyPassed ? getSongCaptureStream() : null));
  const [silentStream, setSilentStream] = useState<MediaStream | null>(null);
  const [shareErrorMessage, setShareErrorMessage] = useState<string | null>(null);
  const [shareErrorKind, setShareErrorKind] = useState<SongCaptureErrorKind | null>(null);
  const onStatusReference = useRef(onStatus);
  const reportedStreamReference = useRef<MediaStream | null>(isAlreadyPassed ? getSongCaptureStream() : null);
  const reportedCaptureIdReference = useRef<string | null>(isAlreadyPassed ? getSongCaptureId() : null);
  const isActiveReference = useRef(isActive);
  const serverStatusReference = useRef(serverStatus);
  const observedTestingStreamReference = useRef<MediaStream | null>(serverStatus === TESTING_STATUS ? getSongCaptureStream() : null);
  const okRetryTimerReference = useRef<number | null>(null);
  const okRetryStreamReference = useRef<MediaStream | null>(null);
  const hasPassed = captureStream !== null && passedStream === captureStream;

  const cancelOkRetry = useCallback(() => {
    if (okRetryTimerReference.current !== null) {
      window.clearTimeout(okRetryTimerReference.current);
      okRetryTimerReference.current = null;
    }
    okRetryStreamReference.current = null;
  }, []);

  const invokeStatus = useCallback((status: ReportableAudioShareStatus, streamCaptureId: string | null) => {
    try {
      const result = streamCaptureId
        ? onStatusReference.current(status, streamCaptureId)
        : onStatusReference.current(status);
      return Promise.resolve(result);
    } catch (error) {
      return Promise.reject(error);
    }
  }, []);

  const reportOkWithRetry = useCallback((stream: MediaStream, streamCaptureId: string | null) => {
    cancelOkRetry();
    okRetryStreamReference.current = stream;

    const attemptReport = (delayMilliseconds: number) => {
      if (
        !isActiveReference.current ||
        getSongCaptureStream() !== stream ||
        okRetryStreamReference.current !== stream
      ) {
        cancelOkRetry();
        return;
      }
      const hasObservedTesting = observedTestingStreamReference.current === stream;
      if (hasServerMovedOutOfTesting(serverStatusReference.current, hasObservedTesting)) {
        cancelOkRetry();
        return;
      }
      void invokeStatus(OK_STATUS, streamCaptureId).then(
        () => {
          if (okRetryStreamReference.current === stream) {
            cancelOkRetry();
          }
        },
        (error) => {
          const currentHasObservedTesting = observedTestingStreamReference.current === stream;
          if (
            !isActiveReference.current ||
            getSongCaptureStream() !== stream ||
            okRetryStreamReference.current !== stream ||
            !isRetryableStatusError(error) ||
            hasServerMovedOutOfTesting(serverStatusReference.current, currentHasObservedTesting)
          ) {
            cancelOkRetry();
            return;
          }
          const nextDelay = Math.min(
            delayMilliseconds * OK_REPORT_RETRY_BACKOFF_MULTIPLIER,
            OK_REPORT_MAX_RETRY_DELAY_MILLISECONDS,
          );
          okRetryTimerReference.current = window.setTimeout(() => {
            okRetryTimerReference.current = null;
            attemptReport(nextDelay);
          }, delayMilliseconds);
        },
      );
    };

    attemptReport(OK_REPORT_INITIAL_RETRY_DELAY_MILLISECONDS);
  }, [cancelOkRetry, invokeStatus]);

  useEffect(() => {
    onStatusReference.current = onStatus;
  });

  useEffect(() => {
    isActiveReference.current = isActive;
    serverStatusReference.current = serverStatus;
    if (captureStream !== null && serverStatus === TESTING_STATUS) {
      observedTestingStreamReference.current = captureStream;
    }
    const pendingStream = okRetryStreamReference.current;
    if (pendingStream === null) return;
    const hasObservedTesting = observedTestingStreamReference.current === pendingStream;
    if (!isActive || captureStream !== pendingStream || hasServerMovedOutOfTesting(serverStatus, hasObservedTesting)) {
      cancelOkRetry();
    }
  }, [cancelOkRetry, captureStream, isActive, serverStatus]);

  useEffect(() => cancelOkRetry, [cancelOkRetry]);

  useEffect(() => {
    if (captureStream === null) {
      const lostCaptureId = reportedCaptureIdReference.current;
      const hadReportedStream = reportedStreamReference.current !== null;
      reportedStreamReference.current = null;
      reportedCaptureIdReference.current = null;
      if (isActive && hadReportedStream) {
        void invokeStatus(NOT_SHARED_STATUS, lostCaptureId).catch(() => {});
      }
      return;
    }
    if (!isActive || reportedStreamReference.current === captureStream) return;
    reportedStreamReference.current = captureStream;
    reportedCaptureIdReference.current = captureId;
    void invokeStatus(TESTING_STATUS, captureId).catch(() => {});
  }, [captureId, captureStream, invokeStatus, isActive]);

  useEffect(() => {
    if (!isActive || !captureStream || hasPassed) return;
    const Context = window.AudioContext ?? (window as AudioContextWindow).webkitAudioContext;
    if (!Context) return;
    const context = new Context();
    let source: MediaStreamAudioSourceNode;
    try {
      source = context.createMediaStreamSource(captureStream);
    } catch {
      void context.close().catch(() => {});
      return;
    }
    const analyser = context.createAnalyser();
    analyser.fftSize = ANALYSER_FFT_SIZE;
    source.connect(analyser);
    void context.resume().catch(() => {});
    const samples = new Float32Array(analyser.fftSize);
    let state = INITIAL_AUDIO_TEST_STATE;
    const sampleInterval = window.setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      const sampledLevel = rootMeanSquare(samples);
      state = advanceAudioTest(state, sampledLevel, Date.now());
      setLevel(sampledLevel);
      if (state.hasPassed) {
        window.clearInterval(sampleInterval);
        setPassedStream(captureStream);
        reportOkWithRetry(captureStream, captureId);
      }
    }, AUDIO_TEST_SAMPLE_INTERVAL_MILLISECONDS);
    const silenceTimeout = window.setTimeout(() => {
      if (state.hasPassed) return;
      setSilentStream(captureStream);
      void invokeStatus(FAILED_STATUS, captureId).catch(() => {});
    }, SILENT_SHARE_TIMEOUT_MILLISECONDS);
    return () => {
      window.clearInterval(sampleInterval);
      window.clearTimeout(silenceTimeout);
      setLevel(0);
      source.disconnect();
      analyser.disconnect();
      void context.close().catch(() => {});
    };
  }, [captureId, captureStream, hasPassed, invokeStatus, isActive, reportOkWithRetry]);

  const share = useCallback(async () => {
    setShareErrorMessage(null);
    setShareErrorKind(null);
    const result = await startSongCapture();
    if (result.errorMessage === null) return;
    setShareErrorMessage(result.errorMessage);
    setShareErrorKind(result.errorKind ?? null);
    if (result.errorKind === "no-audio-track") {
      void invokeStatus(FAILED_STATUS, null).catch(() => {});
    }
  }, [invokeStatus]);

  const changeSharedScreen = useCallback(async () => {
    stopSongCapture();
    await share();
  }, [share]);

  return {
    isCapturing: captureStream !== null,
    level,
    hasPassed,
    isSilent: captureStream !== null && silentStream === captureStream && !hasPassed,
    shareErrorMessage,
    shareErrorKind,
    share,
    changeSharedScreen,
  };
}
