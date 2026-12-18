import { useMutation } from "@tanstack/react-query";

import { customInstance } from "@/lib/axios-instance";

export interface GuestJoinInput {
  code: string;
  name: string;
  pictureId: string;
}

export interface GuestSessionResponse {
  restoreToken?: string;
  groupId?: number;
}

const GUEST_RESTORE_TOKEN_KEY = "hittiguess-guest-restore-token";

export function saveGuestRestoreToken(restoreToken: string) {
  if (typeof window !== "undefined") {
    window.localStorage.setItem(GUEST_RESTORE_TOKEN_KEY, restoreToken);
  }
}

export function readGuestRestoreToken(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  return window.localStorage.getItem(GUEST_RESTORE_TOKEN_KEY);
}

export function clearGuestRestoreToken() {
  if (typeof window !== "undefined") {
    window.localStorage.removeItem(GUEST_RESTORE_TOKEN_KEY);
  }
}

export function useGuestJoin() {
  return useMutation({
    mutationFn: (input: GuestJoinInput) =>
      customInstance<GuestSessionResponse>({
        url: "/api/guest/join",
        method: "POST",
        data: input,
      }),
  });
}

export function useGuestRestore() {
  return useMutation({
    mutationFn: (restoreToken: string) =>
      customInstance<GuestSessionResponse>({
        url: "/api/guest/restore",
        method: "POST",
        data: { restoreToken },
      }),
  });
}
