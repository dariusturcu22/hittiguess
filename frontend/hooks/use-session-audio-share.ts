"use client";

import { useCallback, useEffect } from "react";

import { useReportAudioStatus } from "@/hooks/generated/game-session/game-session";
import { useAudioShareTest, type AudioShareTest } from "@/hooks/use-audio-share-test";
import { NOT_SHARED_STATUS, OK_STATUS, type ReportableAudioShareStatus } from "@/lib/audio-check";

export interface SessionAudioShareOptions {
  sessionId: number;
  isRequiredSharer: boolean;
  audioStatus: string | undefined;
  isPausedForCurrentPlayer: boolean;
  hasSessionEnded: boolean;
}

// Reports lost DJ audio shares to pause the game and handles re-sharing inline.
export function useSessionAudioShare({ sessionId, isRequiredSharer, audioStatus, isPausedForCurrentPlayer, hasSessionEnded }: SessionAudioShareOptions): AudioShareTest {
  const { mutate: reportAudioStatus } = useReportAudioStatus();
  const reportStatus = useCallback((status: ReportableAudioShareStatus) => {
    reportAudioStatus({ sessionId, data: { status } });
  }, [reportAudioStatus, sessionId]);

  const shareTest = useAudioShareTest({ isActive: isPausedForCurrentPlayer && !hasSessionEnded, onStatus: reportStatus });
  const isCapturing = shareTest.isCapturing;

  useEffect(() => {
    if (hasSessionEnded || !isRequiredSharer || audioStatus !== OK_STATUS || isCapturing) return;
    reportStatus(NOT_SHARED_STATUS);
  }, [audioStatus, hasSessionEnded, isCapturing, isRequiredSharer, reportStatus]);

  return shareTest;
}
