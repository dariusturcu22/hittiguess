"use client";

import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { GUEST_AUTH_PROVIDER } from "@/components/report-dialog";
import { getGetActiveMembershipQueryKey, useLeaveGroup } from "@/hooks/generated/group-management/group-management";
import { useGetCurrentUser } from "@/hooks/generated/user-management/user-management";
import { useElementSize } from "@/hooks/use-element-size";
import { useWakeLock } from "@/hooks/use-wake-lock";
import { endSession } from "@/lib/axios-instance";
import { hasDroppedTransport, subscribeToRealtimeStatus } from "@/lib/realtime-transport";
import { tvUnit } from "./tv-layout";
import styles from "./tv.module.css";

const CONTROLS_VISIBLE_MILLISECONDS = 4_000;
const RECONNECT_NOTICE_DELAY_MILLISECONDS = 2_000;
const DEFAULT_UNIT = 1;

const TvUnitContext = createContext(DEFAULT_UNIT);

/** One unit of the TV drawing in pixels, for sizes that a script has to work out. */
export function useTvUnit(): number {
  return useContext(TvUnitContext);
}

function useRecentActivity(): boolean {
  const [isActive, setIsActive] = useState(false);
  useEffect(() => {
    let hideTimer: number | undefined;
    const show = () => {
      setIsActive(true);
      window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => setIsActive(false), CONTROLS_VISIBLE_MILLISECONDS);
    };
    const events = ["pointermove", "pointerdown", "keydown"] as const;
    events.forEach((eventName) => window.addEventListener(eventName, show));
    return () => {
      window.clearTimeout(hideTimer);
      events.forEach((eventName) => window.removeEventListener(eventName, show));
    };
  }, []);
  return isActive;
}

function TvReconnectNotice() {
  const hasDropped = useSyncExternalStore(subscribeToRealtimeStatus, hasDroppedTransport, () => false);
  const [isVisible, setIsVisible] = useState(false);
  useEffect(() => {
    if (!hasDropped) return;
    const delay = window.setTimeout(() => setIsVisible(true), RECONNECT_NOTICE_DELAY_MILLISECONDS);
    return () => {
      window.clearTimeout(delay);
      setIsVisible(false);
    };
  }, [hasDropped]);
  return hasDropped && isVisible ? <TvNotice text="Reconnecting" isAnnounced /> : null;
}

export function TvNotice({ text, isAnnounced = false }: { text: string; isAnnounced?: boolean }) {
  return <p role={isAnnounced ? "status" : undefined} aria-hidden={isAnnounced ? undefined : true} data-tv-notice="" className={styles.notice}>{text}</p>;
}

function LeaveControls({ groupId }: { groupId: number }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: currentUser } = useGetCurrentUser();
  const leaveGroup = useLeaveGroup();
  const [isAsking, setIsAsking] = useState(false);
  const stayReference = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (isAsking) stayReference.current?.focus();
  }, [isAsking]);

  function leave() {
    leaveGroup.mutate({ groupId }, {
      onSuccess: () => {
        if (currentUser?.provider === GUEST_AUTH_PROVIDER) {
          void endSession("/");
          return;
        }
        queryClient.removeQueries({ queryKey: getGetActiveMembershipQueryKey() });
        router.push("/playlists");
      },
      onError: () => toast.error("Could not leave. Try again."),
    });
  }

  if (!isAsking) {
    return <div className={styles.controls}><button type="button" onClick={() => setIsAsking(true)} className={styles.button}>Leave</button></div>;
  }
  return (
    <div role="group" aria-label="Leave the lobby?" className={styles.controls}>
      <button ref={stayReference} type="button" onClick={() => setIsAsking(false)} className={styles.button}>Stay</button>
      <button type="button" onClick={leave} disabled={leaveGroup.isPending} className={`${styles.button} ${styles.dangerButton}`}>Leave the lobby</button>
    </div>
  );
}

// Covers the whole window, so the TV shows no menu. The way out appears with a pointer or a key.
export function TvStage({ groupId, sceneKey, children }: { groupId?: number; sceneKey: string; children: ReactNode }) {
  const [stageReference, stageSize] = useElementSize();
  const isActive = useRecentActivity();
  useWakeLock();

  return (
    <main ref={stageReference} data-tv-screen={sceneKey} data-pointer={isActive ? "active" : "idle"} className={`bg-dotted ${styles.stage}`}>
      <TvUnitContext.Provider value={stageSize ? tvUnit(stageSize.width, stageSize.height) : DEFAULT_UNIT}>
        <div key={sceneKey} className={styles.scene}>{children}</div>
      </TvUnitContext.Provider>
      <TvReconnectNotice />
      {groupId === undefined ? null : <LeaveControls groupId={groupId} />}
    </main>
  );
}
