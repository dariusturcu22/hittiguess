"use client";

import { useEffect, useState } from "react";

import { bulkImportProgressEventSchema, parsePayload, storedBulkImportEventsSchema } from "@/lib/realtime-payloads";
import { createRealtimeTransport } from "@/lib/realtime-transport";
import { readStoredValue, removeStoredValue, writeStoredValue } from "@/lib/browser-storage";

const BULK_IMPORT_PROGRESS_DESTINATION = "/user/queue/bulk-import-progress";
const BULK_IMPORT_EVENTS_STORAGE_KEY = "bulk-import-progress-events";
const BULK_IMPORT_EVENT_NAME = "bulk-import-event";
const BULK_IMPORT_RESET_EVENT_NAME = "bulk-import-progress-reset";
const BULK_IMPORT_CONNECTION_EVENT_NAME = "bulk-import-connection";
const BULK_IMPORT_CONNECTION_STORAGE_KEY = "bulk-import-connection-state";
const PROGRESS_EVENT_PARSE_FAILURE_MESSAGE = "Unable to parse bulk import progress event";
const STORED_EVENTS_PARSE_FAILURE_MESSAGE = "Unable to read stored bulk import progress";

export interface BulkImportProgressEvent {
  importJobId?: string;
  youtubeId: string;
  outcome: "ALREADY_KNOWN" | "RESOLVED" | "UNRESOLVED";
}

interface BulkImportRealtimeOptions {
  subscribeToProgress?: boolean;
}

export function useBulkImportRealtime({
  subscribeToProgress = true,
}: BulkImportRealtimeOptions = {}) {
  const [events, setEvents] = useState<BulkImportProgressEvent[]>(() => {
    if (typeof window === "undefined") {
      return [];
    }
    const savedEvents = readStoredValue("sessionStorage", BULK_IMPORT_EVENTS_STORAGE_KEY);
    if (!savedEvents) {
      return [];
    }
    try {
      return parsePayload(savedEvents, storedBulkImportEventsSchema);
    } catch (storedEventsError) {
      console.warn(STORED_EVENTS_PARSE_FAILURE_MESSAGE, storedEventsError);
      removeStoredValue("sessionStorage", BULK_IMPORT_EVENTS_STORAGE_KEY);
      return [];
    }
  });
  const [isConnected, setIsConnected] = useState(
    () => typeof window !== "undefined" && readStoredValue("sessionStorage", BULK_IMPORT_CONNECTION_STORAGE_KEY) === "true",
  );

  useEffect(() => {
    writeStoredValue("sessionStorage", BULK_IMPORT_EVENTS_STORAGE_KEY, JSON.stringify(events));
  }, [events]);

  useEffect(() => {
    const clearProgressEvents = () => setEvents([]);
    window.addEventListener(BULK_IMPORT_RESET_EVENT_NAME, clearProgressEvents);
    return () => window.removeEventListener(BULK_IMPORT_RESET_EVENT_NAME, clearProgressEvents);
  }, []);

  useEffect(() => {
    const updateConnectionState = (event: Event) => {
      setIsConnected((event as CustomEvent<boolean>).detail);
    };
    window.addEventListener(BULK_IMPORT_CONNECTION_EVENT_NAME, updateConnectionState);
    return () => window.removeEventListener(BULK_IMPORT_CONNECTION_EVENT_NAME, updateConnectionState);
  }, []);

  useEffect(() => {
    if (!subscribeToProgress) {
      const addProgressEvent = (event: Event) => {
        const progressEvent = event as CustomEvent<BulkImportProgressEvent>;
        setEvents((previousEvents) => [...previousEvents, progressEvent.detail]);
      };
      window.addEventListener(BULK_IMPORT_EVENT_NAME, addProgressEvent);
      return () => {
        window.removeEventListener(BULK_IMPORT_EVENT_NAME, addProgressEvent);
      };
    }

    const transport = createRealtimeTransport();
    function publishConnectionState(isNowConnected: boolean) {
      setIsConnected(isNowConnected);
      writeStoredValue("sessionStorage", BULK_IMPORT_CONNECTION_STORAGE_KEY, String(isNowConnected));
      window.dispatchEvent(new CustomEvent(BULK_IMPORT_CONNECTION_EVENT_NAME, { detail: isNowConnected }));
    }
    transport.onStateChange(() => publishConnectionState(transport.getConnectionState() === "connected"));
    transport.subscribe(BULK_IMPORT_PROGRESS_DESTINATION, (message) => {
      let progressEvent: BulkImportProgressEvent;
      try {
        progressEvent = parsePayload(message.body, bulkImportProgressEventSchema);
      } catch (parseError) {
        console.warn(PROGRESS_EVENT_PARSE_FAILURE_MESSAGE, parseError);
        return;
      }
      setEvents((previousEvents) => [...previousEvents, progressEvent]);
      window.dispatchEvent(new CustomEvent(BULK_IMPORT_EVENT_NAME, { detail: progressEvent }));
    });
    transport.activate();
    return () => {
      publishConnectionState(false);
      void transport.close();
    };
  }, [subscribeToProgress]);

  function reset() {
    setEvents([]);
    removeStoredValue("sessionStorage", BULK_IMPORT_EVENTS_STORAGE_KEY);
    window.dispatchEvent(new Event(BULK_IMPORT_RESET_EVENT_NAME));
  }

  return { events, isConnected, reset };
}
