"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { LEAVE_DURATION_MILLISECONDS } from "@/hooks/use-leaving-value";

export const GAME_MESSAGE_DURATION_MILLISECONDS = 4_000;
export const MAXIMUM_VISIBLE_GAME_MESSAGES = 3;

export interface GameMessage {
  text: string;
  playerId?: number;
  playerName?: string;
}

export interface VisibleGameMessage extends GameMessage {
  key: number;
  isLeaving: boolean;
}

// Every message gets its own line and its own time on screen, so a new one never replaces another.
export function useGameMessages() {
  const [messages, setMessages] = useState<VisibleGameMessage[]>([]);
  const nextKeyReference = useRef(0);
  const timeoutsReference = useRef(new Set<number>());

  useEffect(() => {
    const timeouts = timeoutsReference.current;
    return () => timeouts.forEach((timeout) => window.clearTimeout(timeout));
  }, []);

  const runLater = useCallback((action: () => void, delayMilliseconds: number) => {
    const timeout = window.setTimeout(() => {
      timeoutsReference.current.delete(timeout);
      action();
    }, delayMilliseconds);
    timeoutsReference.current.add(timeout);
  }, []);

  const removeMessages = useCallback((isRemoved: (message: VisibleGameMessage) => boolean) => {
    setMessages((current) => current.map((message) => (isRemoved(message) && !message.isLeaving ? { ...message, isLeaving: true } : message)));
    runLater(() => setMessages((current) => current.filter((message) => !(isRemoved(message) && message.isLeaving))), LEAVE_DURATION_MILLISECONDS);
  }, [runLater]);

  const addMessage = useCallback((message: GameMessage) => {
    const key = nextKeyReference.current;
    nextKeyReference.current += 1;
    setMessages((current) => [...current, { ...message, key, isLeaving: false }]);
    removeMessages((shown) => shown.key <= key - MAXIMUM_VISIBLE_GAME_MESSAGES);
    runLater(() => removeMessages((shown) => shown.key === key), GAME_MESSAGE_DURATION_MILLISECONDS);
  }, [removeMessages, runLater]);

  const clearMessages = useCallback(() => {
    const lastKey = nextKeyReference.current;
    removeMessages((shown) => shown.key < lastKey);
  }, [removeMessages]);

  return { messages, addMessage, clearMessages };
}
