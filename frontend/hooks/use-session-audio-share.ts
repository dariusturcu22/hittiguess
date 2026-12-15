"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";

import { useReportAudioStatus } from "@/hooks/generated/game-session/game-session";
import { useAudioShareTest, type AudioShareTest } from "@/hooks/use-audio-share-test";
import { NOT_SHARED_STATUS, OK_STATUS, type AudioShareStatus, type ReportableAudioShareStatus } from "@/lib/audio-check";
import { getSongCaptureId, subscribeSongCapture } from "@/lib/song-capture";

export interface SessionAudioShareOptions {
  sessionId: number;
  isRequiredSharer: boolean;
  audioStatus: string | undefined;
  isPausedForCurrentPlayer: boolean;
  hasSessionEnded: boolean;
}

// Reports lost DJ audio shares to pause the game and handles re-sharing inline.
export function useSessionAudioShare({ sessionId, isRequiredSharer, audioStatus, isPausedForCurrentPlayer, hasSessionEnded }: SessionAudioShareOptions): AudioShareTest {
  const { mutateAsync: reportAudioStatusAsync } = useReportAudioStatus();
  const captureId = useSyncExternalStore(subscribeSongCapture, getSongCaptureId, () => null);
  const heldCaptureReference = useRef<{ hasHeld: boolean; captureId: string | null }>({ hasHeld: false, captureId: null });

  const reportStatus = useCallback((status: ReportableAudioShareStatus, reportCaptureId?: string) => {
    const data = reportCaptureId ? { status, captureId: reportCaptureId } : { status };
    return reportAudioStatusAsync({ sessionId, data });
  }, [reportAudioStatusAsync, sessionId]);

  const shareTest = useAudioShareTest({
    isActive: isPausedForCurrentPlayer && !hasSessionEnded,
    serverStatus: audioStatus as AudioShareStatus | undefined,
    onStatus: reportStatus,
  });
  const isCapturing = shareTest.isCapturing;

  useEffect(() => {
    if (isCapturing) {
      heldCaptureReference.current = { hasHeld: true, captureId };
      return;
    }
    if (!heldCaptureReference.current.hasHeld) return;
    if (audioStatus === undefined && !hasSessionEnded) return;
    const lostCaptureId = heldCaptureReference.current.captureId;
    heldCaptureReference.current = { hasHeld: false, captureId: null };
    if (hasSessionEnded || !isRequiredSharer || audioStatus !== OK_STATUS) return;
    void reportStatus(NOT_SHARED_STATUS, lostCaptureId ?? undefined).catch(() => {});
  }, [audioStatus, captureId, hasSessionEnded, isCapturing, isRequiredSharer, reportStatus]);

  return shareTest;
}
