"use client";

import { useSyncExternalStore } from "react";

import { activePlaylistImportJobSchema, parsePayload } from "@/lib/realtime-payloads";
import { readStoredValue, removeStoredValue, writeStoredValue } from "@/lib/browser-storage";

export interface ActivePlaylistImportJob {
  importJobId: string;
  playlistId: number;
}

const ACTIVE_IMPORT_STORAGE_KEY = "hittiguess-active-playlist-import";
const STORED_JOB_PARSE_FAILURE_MESSAGE = "Unable to read the stored playlist import job";
export const PLAYLIST_IMPORT_STARTED_EVENT_NAME = "playlist-import-started";

const activeImportListeners = new Set<() => void>();
let cachedStorageValue: string | null = null;
let cachedActiveImportJob: ActivePlaylistImportJob | null = null;

function parseStoredJob(storedJob: string | null): ActivePlaylistImportJob | null {
  if (!storedJob) {
    return null;
  }
  try {
    return parsePayload(storedJob, activePlaylistImportJobSchema);
  } catch (storedJobError) {
    console.warn(STORED_JOB_PARSE_FAILURE_MESSAGE, storedJobError);
    removeStoredValue("localStorage", ACTIVE_IMPORT_STORAGE_KEY);
    return null;
  }
}

function notifyActiveImportListeners() {
  for (const listener of activeImportListeners) {
    listener();
  }
}

function handleImportStartedEvent(event: Event) {
  cachedStorageValue = readStoredValue("localStorage", ACTIVE_IMPORT_STORAGE_KEY);
  cachedActiveImportJob = (event as CustomEvent<ActivePlaylistImportJob>).detail ?? null;
  notifyActiveImportListeners();
}

function subscribeToActiveImportJob(listener: () => void) {
  if (activeImportListeners.size === 0) {
    window.addEventListener(PLAYLIST_IMPORT_STARTED_EVENT_NAME, handleImportStartedEvent);
  }
  activeImportListeners.add(listener);
  return () => {
    activeImportListeners.delete(listener);
    if (activeImportListeners.size === 0) {
      window.removeEventListener(PLAYLIST_IMPORT_STARTED_EVENT_NAME, handleImportStartedEvent);
    }
  };
}

// Persists the running import job across reloads for both the detail view and sidebar indicator.
export function loadActiveImportJob(): ActivePlaylistImportJob | null {
  if (typeof window === "undefined") {
    return null;
  }
  const storedJob = readStoredValue("localStorage", ACTIVE_IMPORT_STORAGE_KEY);
  if (storedJob !== cachedStorageValue) {
    cachedStorageValue = storedJob;
    cachedActiveImportJob = parseStoredJob(storedJob);
  }
  return cachedActiveImportJob;
}

export function useActiveImportJob(): ActivePlaylistImportJob | null {
  return useSyncExternalStore(subscribeToActiveImportJob, loadActiveImportJob, () => null);
}

export function saveActiveImportJob(job: ActivePlaylistImportJob) {
  const serializedJob = JSON.stringify(job);
  writeStoredValue("localStorage", ACTIVE_IMPORT_STORAGE_KEY, serializedJob);
  cachedStorageValue = serializedJob;
  cachedActiveImportJob = job;
  window.dispatchEvent(new CustomEvent(PLAYLIST_IMPORT_STARTED_EVENT_NAME, { detail: job }));
}

export function clearActiveImportJob() {
  removeStoredValue("localStorage", ACTIVE_IMPORT_STORAGE_KEY);
  cachedStorageValue = null;
  cachedActiveImportJob = null;
  notifyActiveImportListeners();
}

const SETTLED_ITEM_STATUSES = new Set(["RESOLVED", "ALREADY_KNOWN", "UNRESOLVED"]);
const WORKING_ITEM_STATUSES = new Set(["IDENTIFYING", "DATING"]);
const ADDED_ITEM_STATUSES = new Set(["RESOLVED", "ALREADY_KNOWN"]);

export interface ImportItemCounts {
  total: number;
  settled: number;
  working: number;
  waiting: number;
  added: number;
  unmatched: number;
}

export function countImportItems(items: { status?: string }[]): ImportItemCounts {
  const statusOf = (item: { status?: string }) => item.status ?? "PENDING";
  return {
    total: items.length,
    settled: items.filter((item) => SETTLED_ITEM_STATUSES.has(statusOf(item))).length,
    working: items.filter((item) => WORKING_ITEM_STATUSES.has(statusOf(item))).length,
    waiting: items.filter((item) => statusOf(item) === "PENDING").length,
    added: items.filter((item) => ADDED_ITEM_STATUSES.has(statusOf(item))).length,
    unmatched: items.filter((item) => statusOf(item) === "UNRESOLVED").length,
  };
}
