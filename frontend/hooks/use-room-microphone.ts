"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

// The voice clean-up of a browser removes music, so it stays off.
const ROOM_SOUND_CONSTRAINTS: MediaStreamConstraints = {
  audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
};

function subscribeToVisibility(onChange: () => void): () => void {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

function readIsVisible(): boolean {
  return document.visibilityState !== "hidden";
}

export function canHearRoom(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function";
}

function stopStream(stream: MediaStream) {
  stream.getTracks().forEach((track) => track.stop());
}

interface RoomMicrophoneOptions {
  // False for the DJ, whose phone plays the song, and outside a game in one room.
  isAllowed: boolean;
  // False while no sound bars are on the screen. The microphone then gives silence.
  isListening: boolean;
}

export interface RoomMicrophone {
  stream: MediaStream | null;
  isOn: boolean;
  isBlocked: boolean;
  hasAgreed: boolean;
  turnOn: () => void;
  turnOff: () => void;
}

/**
 * Opens the microphone for the sound bars. The stream goes only to the local level meter: nothing
 * records it or sends it. The microphone closes while the page is hidden or the player is the DJ.
 */
export function useRoomMicrophone({ isAllowed, isListening }: RoomMicrophoneOptions): RoomMicrophone {
  const [isOn, setIsOn] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);
  const [hasAgreed, setHasAgreed] = useState(false);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const isVisible = useSyncExternalStore(subscribeToVisibility, readIsVisible, () => true);
  const isListeningReference = useRef(isListening);
  const shouldHold = isOn && isAllowed && isVisible;

  useEffect(() => {
    if (!shouldHold) return;
    let isCancelled = false;
    let openedStream: MediaStream | null = null;
    navigator.mediaDevices.getUserMedia(ROOM_SOUND_CONSTRAINTS).then((roomStream) => {
      if (isCancelled) {
        stopStream(roomStream);
        return;
      }
      openedStream = roomStream;
      roomStream.getAudioTracks().forEach((track) => {
        track.enabled = isListeningReference.current;
        track.addEventListener("ended", () => { if (!isCancelled) setIsOn(false); });
      });
      setHasAgreed(true);
      setStream(roomStream);
    }).catch(() => {
      if (isCancelled) return;
      setIsBlocked(true);
      setIsOn(false);
    });
    return () => {
      isCancelled = true;
      if (openedStream) stopStream(openedStream);
      setStream(null);
    };
  }, [shouldHold]);

  useEffect(() => {
    isListeningReference.current = isListening;
    stream?.getAudioTracks().forEach((track) => { track.enabled = isListening; });
  }, [isListening, stream]);

  const turnOn = useCallback(() => {
    setIsBlocked(false);
    setIsOn(true);
  }, []);
  const turnOff = useCallback(() => setIsOn(false), []);

  return { stream, isOn, isBlocked, hasAgreed, turnOn, turnOff };
}
