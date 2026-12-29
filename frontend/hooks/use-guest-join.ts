"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { customInstance } from "@/lib/axios-instance";
import {
  clearGuestRestoreToken,
  isGuestSeatGone,
  readGuestRestoreToken,
  restoreGuestSession,
  restoreGuestSessionOnce,
  saveGuestRestoreToken,
  type GuestSessionResponse,
} from "@/lib/guest-restore";

export type { GuestSessionResponse };
export { clearGuestRestoreToken, readGuestRestoreToken, restoreGuestSession, saveGuestRestoreToken };

export interface GuestJoinInput {
  code: string;
  name: string;
  pictureId: string;
  restoreToken?: string;
}

// A join signs the browser in as a new guest. The stored answers belong to the previous one, who has no seat in this lobby.
export function useGuestJoin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: GuestJoinInput) =>
      customInstance<GuestSessionResponse>({
        url: "/api/guest/join",
        method: "POST",
        data: input,
      }),
    onSuccess: () => queryClient.removeQueries(),
  });
}

export interface GuestCodeCheckInput {
  code: string;
  restoreToken?: string;
}

/** Refuses a code that opens no game, before the guest picks a name and a picture. */
export function useGuestCodeCheck() {
  return useMutation({
    mutationFn: (input: GuestCodeCheckInput) =>
      customInstance<void>({
        url: "/api/guest/check-code",
        method: "POST",
        data: input,
      }),
  });
}

export function useGuestRestore() {
  return useMutation({
    mutationFn: (restoreToken: string) => restoreGuestSessionOnce(restoreToken),
  });
}

// A guest has no refresh token. On a page load with a stored restore token, swap it for a
// fresh access cookie before the page sends authenticated requests.
export function useGuestSessionRestore() {
  const [restoreToken] = useState(() => readGuestRestoreToken());
  const [isRestoring, setIsRestoring] = useState(restoreToken !== null);
  const restorePromiseReference = useRef<Promise<GuestSessionResponse> | null>(null);

  useEffect(() => {
    if (restoreToken === null) {
      return;
    }
    if (restorePromiseReference.current === null) {
      restorePromiseReference.current = restoreGuestSessionOnce(restoreToken);
    }
    let isCancelled = false;
    restorePromiseReference.current
      .catch((restoreError) => {
        if (isGuestSeatGone(restoreError)) clearGuestRestoreToken();
      })
      .finally(() => {
        if (!isCancelled) setIsRestoring(false);
      });
    return () => {
      isCancelled = true;
    };
  }, [restoreToken]);

  return { isRestoring };
}
