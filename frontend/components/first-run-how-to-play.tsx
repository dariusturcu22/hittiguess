"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";

import { HowToPlaySheet } from "@/components/how-to-play";
import {
  getGetCurrentUserQueryKey,
  useGetCurrentUser,
  useMarkHowToPlaySeen,
} from "@/hooks/generated/user-management/user-management";
import type { UserDetailDTO } from "@/hooks/models";

const GAME_ROUTE_PREFIX = "/sessions/";

// Opens How to play once for a new account. A game screen, including the TV board, is never covered.
export function FirstRunHowToPlay() {
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const { data: user } = useGetCurrentUser({ query: { retry: false } });
  const { mutate: markSeen } = useMarkHowToPlaySeen();
  const [dismissedUserId, setDismissedUserId] = useState<number | null>(null);
  const isPending = user?.howToPlayPromptPending === true && user.id !== dismissedUserId;
  if (!isPending || user?.termsAcceptanceRequired === true || pathname.startsWith(GAME_ROUTE_PREFIX)) return null;

  function dismiss() {
    setDismissedUserId(user?.id ?? null);
    queryClient.setQueryData<UserDetailDTO>(getGetCurrentUserQueryKey(), (current) =>
      current ? { ...current, howToPlayPromptPending: false } : current,
    );
    markSeen();
  }

  return <HowToPlaySheet open onOpenChange={(open) => { if (!open) dismiss(); }} />;
}
