"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Headphones, Loader2, Mic, MicOff, Phone, PhoneOff, Settings } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";

import { getGetActiveMembershipQueryKey, getGetGroupQueryKey, useGetActiveMembership, useJoinVoice, useLeaveVoice, useReportAudioCapability } from "@/hooks/generated/group-management/group-management";
import { useGetCurrentUser } from "@/hooks/generated/user-management/user-management";
import { useVoiceMesh } from "@/hooks/use-voice-mesh";
import { useAudioDevices } from "@/hooks/use-audio-devices";
import { isRoomPlayMode } from "@/lib/play-mode";
import { Button } from "@/components/shadcn/button";
import { canShareSongAudio } from "@/lib/youtube-link-out";
import { VoiceSettingsPopup } from "@/components/voice-settings-popup";
import { VoiceMemberList } from "@/components/voice-member-list";

const RAIL_CLASSES = "flex h-full min-h-0 w-[76px] shrink-0 flex-col items-center border-l-[3px] border-sidebar-border bg-sidebar py-5 short:py-4 very-short:py-3";


export function AppVoiceSidebar() {
  const queryClient = useQueryClient();
  const activeMembershipQuery = useGetActiveMembership({ query: { retry: false } });
  const currentUserQuery = useGetCurrentUser();
  const joinVoice = useJoinVoice();
  const leaveVoice = useLeaveVoice();
  const { mutate: reportAudioCapability } = useReportAudioCapability();
  const [microphoneError, setMicrophoneError] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const pathname = usePathname();
  // The drawer belongs to the page it was opened on, so navigation closes it.
  const [drawerOpenPathname, setDrawerOpenPathname] = useState<string | null>(null);
  // Connects the signaling socket before announcing join so incoming offers can land.
  const [isJoiningCall, setIsJoiningCall] = useState(false);
  const isJoinRequestSentReference = useRef(false);
  const { microphoneDeviceId, speakerDeviceId, microphoneVolume, speakerVolume } = useAudioDevices();
  const activeGroup = activeMembershipQuery.data;
  const groupId = activeGroup?.id;
  const currentMember = activeGroup?.members?.find((member) => member.userId === currentUserQuery.data?.id);
  const isInVoice = Boolean(currentMember?.isInVoice);
  // Report browser audio-capture capability once per group after membership includes this user.
  const reportedGroupReference = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!currentUserQuery.data) return;
    if (currentMember === undefined) {
      reportedGroupReference.current = undefined;
      return;
    }
    if (groupId === undefined || reportedGroupReference.current === groupId) return;
    reportedGroupReference.current = groupId;
    reportAudioCapability({ groupId, data: { canShareAudio: canShareSongAudio(navigator.userAgent, navigator.maxTouchPoints) } });
  }, [currentMember, currentUserQuery.data, groupId, reportAudioCapability]);
  const voiceMembers = (activeGroup?.members ?? []).filter((member) => member.isInVoice);
  const refreshVoicePresence = useCallback(() => {
    if (groupId) void queryClient.invalidateQueries({ queryKey: getGetGroupQueryKey(groupId) });
    void queryClient.invalidateQueries({ queryKey: getGetActiveMembershipQueryKey() });
  }, [groupId, queryClient]);
  const voiceMesh = useVoiceMesh(groupId ?? 0, currentUserQuery.data?.id, voiceMembers, isInVoice || isJoiningCall, {
    microphoneDeviceId,
    speakerDeviceId,
    microphoneVolume,
    speakerVolume,
    onPresenceChange: refreshVoicePresence,
  });
  const microphoneMessage = voiceMesh.microphoneErrorMessage
    ?? ((microphoneError || voiceMesh.microphoneError) ? "Microphone permission is needed." : null);

  // Stop microphone capture if the player leaves or is removed from the group.
  // An empty `/api/groups/active` answer (HTTP 204) resolves to "", which counts as no group.
  const { stopVoice } = voiceMesh;
  const hasGroup = Boolean(activeGroup);
  useEffect(() => {
    if (!hasGroup && !activeMembershipQuery.isLoading) stopVoice();
  }, [activeMembershipQuery.isLoading, hasGroup, stopVoice]);

  const { isSignalConnected, isVoiceStarted } = voiceMesh;
  const { mutate: announceJoin } = joinVoice;
  const { mutate: announceLeave } = leaveVoice;
  // Clear stale server call presence after a reload or closed tab when local audio is inactive.
  const isStaleLeaveSentReference = useRef(false);
  useEffect(() => {
    if (!isInVoice) {
      isStaleLeaveSentReference.current = false;
      return;
    }
    if (isVoiceStarted || isJoiningCall || !groupId || !currentUserQuery.data || isStaleLeaveSentReference.current) return;
    isStaleLeaveSentReference.current = true;
    announceLeave({ groupId }, { onSuccess: refreshVoicePresence });
  }, [announceLeave, currentUserQuery.data, groupId, isInVoice, isJoiningCall, isVoiceStarted, refreshVoicePresence]);
  useEffect(() => {
    if (!isJoiningCall || !isSignalConnected || !groupId || isJoinRequestSentReference.current) return;
    isJoinRequestSentReference.current = true;
    announceJoin({ groupId }, {
      onSuccess: refreshVoicePresence,
      onError: () => setIsJoiningCall(false),
      onSettled: () => {
        isJoinRequestSentReference.current = false;
      },
    });
  }, [announceJoin, groupId, isJoiningCall, isSignalConnected, refreshVoicePresence]);
  if (isInVoice && isJoiningCall) setIsJoiningCall(false);

  async function joinCall() {
    if (!groupId) return;
    try {
      await voiceMesh.startMicrophone();
      setMicrophoneError(false);
      setIsJoiningCall(true);
    } catch {
      setMicrophoneError(true);
    }
  }

  function leaveCall() {
    if (!groupId) return;
    voiceMesh.stopVoice();
    leaveVoice.mutate({ groupId }, { onSuccess: refreshVoicePresence });
  }

  function toggleMute() {
    voiceMesh.toggleMute();
  }

  function toggleDeafen() {
    voiceMesh.toggleDeafen();
  }

  // Room mode has no voice, so the rail never shows for a room group.
  if (!activeGroup || isRoomPlayMode(activeGroup.playMode)) return null;

  const memberList = <VoiceMemberList members={voiceMembers} currentUserId={currentUserQuery.data?.id} localStatus={voiceMesh.localStatus} memberStatuses={voiceMesh.memberStatuses} />;
  const joinButton = <Button type="button" variant="outline" size="icon-lg" title="Join call" aria-label="Join call" onClick={joinCall} disabled={isJoiningCall} className="size-[46px] rounded-full border-dashed border-primary text-primary">{isJoiningCall ? <Loader2 className="size-4 animate-spin" /> : <Phone className="size-[19px]" />}</Button>;
  const joinSlot = <div className="flex h-[86px] shrink-0 flex-col items-center gap-1.5">{joinButton}<span className="max-w-[64px] truncate text-[10px] text-sidebar-foreground">Join</span></div>;
  const microphoneErrorNotice = microphoneMessage ? <p className="mb-2 text-center text-[9px] text-destructive">{microphoneMessage}</p> : null;

  const isLobbyPage = pathname?.startsWith("/groups/") ?? false;
  const isDrawerOpen = drawerOpenPathname !== null && drawerOpenPathname === pathname;
  const isResultsPage = (pathname?.startsWith("/sessions/") && pathname.endsWith("/results")) ?? false;
  // The results screen shows the button only while a call is running, beside its bottom buttons.
  const hasDrawer = isLobbyPage || (isResultsPage && voiceMembers.length > 0);
  const drawerToggle: ReactNode = hasDrawer ? (
    <>
      <button
        type="button"
        aria-label={voiceMembers.length > 0 ? `Voice, ${voiceMembers.length} in the call` : "Voice"}
        aria-expanded={isDrawerOpen}
        onClick={() => setDrawerOpenPathname(isDrawerOpen ? null : pathname)}
        data-voice-toggle=""
        className={`lobby-rail-toggle fixed z-[60] ${isResultsPage ? "bottom-3.5 left-4 size-14" : "right-4 top-3.5 size-12"} items-center justify-center rounded-full border-2 border-border bg-card text-card-foreground shadow-[4px_4px_0_rgba(0,0,0,0.3)]`}
      >
        <Headphones className="size-5" aria-hidden="true" />
        {voiceMembers.length > 0 ? <span className="absolute -right-1.5 -top-1.5 h-5 min-w-5 rounded-full bg-green px-1 text-xs font-bold leading-5 text-green-foreground">{voiceMembers.length}</span> : null}
      </button>
      {isDrawerOpen ? <button type="button" aria-label="Close voice overlay" onClick={() => setDrawerOpenPathname(null)} className="fixed inset-0 z-40 cursor-default bg-black/50 md:hidden" /> : null}
    </>
  ) : null;
  const rail = (children: ReactNode, extraClasses = "") => (
    <>
      {drawerToggle}
      <aside aria-label="Voice sidebar" data-lobby-rail="end" data-open={isDrawerOpen} className={`${extraClasses} ${RAIL_CLASSES}`}>{children}</aside>
    </>
  );

  if (!isInVoice) return rail(<VoiceMemberList members={voiceMembers} currentUserId={currentUserQuery.data?.id} localStatus={voiceMesh.localStatus} memberStatuses={voiceMesh.memberStatuses} trailingSlot={<>{joinSlot}{microphoneErrorNotice}</>} />);

  return rail(<>{memberList}<div className="flex-1" />{microphoneMessage ? <p className="mb-2 text-center text-[9px] text-destructive">{microphoneMessage}</p> : null}<div className="flex shrink-0 flex-col items-center gap-2.5">{isInVoice ? <><Button type="button" variant="ghost" size="icon-lg" title="Mute" aria-label="Mute" aria-pressed={voiceMesh.isMuted} onClick={toggleMute} className="rounded-xl bg-card text-card-foreground">{voiceMesh.isMuted ? <MicOff className="size-[19px]" /> : <Mic className="size-[19px]" />}</Button><Button type="button" variant="ghost" size="icon-lg" title="Deafen" aria-label="Deafen" aria-pressed={voiceMesh.isDeafened} onClick={toggleDeafen} className={`rounded-xl ${voiceMesh.isDeafened ? "bg-primary text-primary-foreground" : "bg-card text-card-foreground"}`}><Headphones className="size-[19px]" /></Button><Button type="button" variant="ghost" size="icon-lg" title="Voice settings" aria-label="Voice settings" onClick={() => setIsSettingsOpen((currentValue) => !currentValue)} className={`rounded-xl ${isSettingsOpen ? "bg-primary text-primary-foreground" : "bg-card text-card-foreground"}`}><Settings className="size-[19px]" /></Button><div className="my-1 h-0.5 w-8 bg-sidebar-border" /><Button type="button" variant="destructive" size="icon-lg" title="Leave voice" aria-label="Leave voice" onClick={leaveCall} disabled={leaveVoice.isPending} className="rounded-xl">{leaveVoice.isPending ? <Loader2 className="size-4 animate-spin" /> : <PhoneOff className="size-[19px]" />}</Button></> : joinButton}</div>{isSettingsOpen ? <VoiceSettingsPopup onClose={() => setIsSettingsOpen(false)} /> : null}</>, "relative");
}
