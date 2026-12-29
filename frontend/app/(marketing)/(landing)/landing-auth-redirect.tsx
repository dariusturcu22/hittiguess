"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

import { useGetCurrentUser } from "@/hooks/generated/user-management/user-management";
import { PLAY_ROUTE } from "@/lib/app-routes";

export function LandingAuthRedirect() {
  const router = useRouter();
  const currentUserQuery = useGetCurrentUser({
    query: { retry: false },
    request: { skipAuthRedirect: true },
  });

  useEffect(() => {
    if (currentUserQuery.data) {
      router.replace(PLAY_ROUTE);
    }
  }, [currentUserQuery.data, router]);

  return null;
}
