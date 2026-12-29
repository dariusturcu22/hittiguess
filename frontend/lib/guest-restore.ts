import axios from "axios";

import { readStoredValue, removeStoredValue, writeStoredValue } from "@/lib/browser-storage";
import { markLoginRenewed } from "@/lib/login-freshness";

export interface GuestSessionResponse {
  restoreToken?: string;
  groupId?: number;
}

const GUEST_RESTORE_TOKEN_KEY = "hittiguess-guest-restore-token";
const GUEST_TAB_KEY = "hittiguess-guest-tab";
const SEAT_GONE_STATUS = 404;
const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";

let guestRestoreInFlight: Promise<GuestSessionResponse> | null = null;

export function saveGuestRestoreToken(restoreToken: string) {
  if (typeof window !== "undefined") {
    writeStoredValue("localStorage", GUEST_RESTORE_TOKEN_KEY, restoreToken);
    writeStoredValue("sessionStorage", GUEST_TAB_KEY, "true");
  }
}

export function readGuestRestoreToken(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  const restoreToken = readStoredValue("localStorage", GUEST_RESTORE_TOKEN_KEY);
  if (restoreToken !== null) writeStoredValue("sessionStorage", GUEST_TAB_KEY, "true");
  return restoreToken;
}

// Outlives the restore token, which is cleared as soon as the server refuses it.
export function hasPlayedAsGuest(): boolean {
  return typeof window !== "undefined" && readStoredValue("sessionStorage", GUEST_TAB_KEY) !== null;
}

export function clearGuestRestoreToken() {
  if (typeof window !== "undefined") {
    removeStoredValue("localStorage", GUEST_RESTORE_TOKEN_KEY);
  }
}

// A network error or a busy server leaves the seat in place, so the token must survive them.
export function isGuestSeatGone(error: unknown): boolean {
  return (error as { response?: { status?: number } } | undefined)?.response?.status === SEAT_GONE_STATUS;
}

export function restoreGuestSession(restoreToken: string) {
  return axios
    .post<GuestSessionResponse>(`${API_BASE_URL}/api/guest/restore`, { restoreToken }, { withCredentials: true })
    .then((response) => response.data);
}

// Shares one restore request across the shell queries and the session page after a reload.
export function restoreGuestSessionOnce(restoreToken: string): Promise<GuestSessionResponse> {
  if (guestRestoreInFlight === null) {
    guestRestoreInFlight = restoreGuestSession(restoreToken)
      .then((session) => {
        markLoginRenewed();
        if (session.restoreToken) saveGuestRestoreToken(session.restoreToken);
        return session;
      })
      .finally(() => {
        guestRestoreInFlight = null;
      });
  }
  return guestRestoreInFlight;
}
