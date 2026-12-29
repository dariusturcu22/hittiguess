"use client";

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { readStoredValue, writeStoredValue } from "@/lib/browser-storage";

// A player's own mutes live in this browser only. Muting hides messages, it changes nothing for anyone else.
export const MUTED_CHAT_PLAYERS_STORAGE_KEY = "hittiguess-muted-chat-players";
const MUTED_IDS_SCHEMA = z.array(z.number());
const NO_MUTED_IDS: readonly number[] = [];

const listeners = new Set<() => void>();
let cachedStorageValue: string | null = null;
let cachedMutedIds: readonly number[] = NO_MUTED_IDS;

function parseMutedIds(storedValue: string | null): readonly number[] {
  if (!storedValue) return NO_MUTED_IDS;
  try {
    return MUTED_IDS_SCHEMA.parse(JSON.parse(storedValue));
  } catch {
    return NO_MUTED_IDS;
  }
}

export function loadMutedChatPlayerIds(): readonly number[] {
  if (typeof window === "undefined") return NO_MUTED_IDS;
  const storedValue = readStoredValue("localStorage", MUTED_CHAT_PLAYERS_STORAGE_KEY);
  if (storedValue !== cachedStorageValue) {
    cachedStorageValue = storedValue;
    cachedMutedIds = parseMutedIds(storedValue);
  }
  return cachedMutedIds;
}

export function setChatPlayerMuted(playerId: number, isMuted: boolean) {
  const otherIds = loadMutedChatPlayerIds().filter((mutedId) => mutedId !== playerId);
  const mutedIds = isMuted ? [...otherIds, playerId] : otherIds;
  writeStoredValue("localStorage", MUTED_CHAT_PLAYERS_STORAGE_KEY, JSON.stringify(mutedIds));
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function useMutedChatPlayerIds(): readonly number[] {
  return useSyncExternalStore(subscribe, loadMutedChatPlayerIds, () => NO_MUTED_IDS);
}
