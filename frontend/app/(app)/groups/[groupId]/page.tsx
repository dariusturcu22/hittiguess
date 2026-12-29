"use client";

import { use, useCallback, useEffect, useMemo, useRef, useState, Suspense } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Copy, Loader2, MessageCircle, Play, Settings, CircleHelp } from "lucide-react";

import {
  getGetGroupQueryKey,
  getGetActiveMembershipQueryKey,
  useGetGroup,
  useLeaveGroup,
  useRemoveMember,
  usePromoteMember1,
  useStartGameSession,
  useUpdateGroupSettings,
} from "@/hooks/generated/group-management/group-management";
import { useGetCurrentUser, useGetUserPlaylists } from "@/hooks/generated/user-management/user-management";
import { useGetActiveSessionForGroup } from "@/hooks/generated/game-session/game-session";
import type { UpdateGroupSettingsRequestDifficultyTier } from "@/hooks/models/updateGroupSettingsRequestDifficultyTier";
import type { GroupDetailDTO } from "@/hooks/models/groupDetailDTO";
import type { MemberDTO } from "@/hooks/models/memberDTO";
import { useQueryClient } from "@tanstack/react-query";
import { isForbiddenOrNotFoundError } from "@/lib/query-error";
import { copyText } from "@/lib/clipboard";
import { writeSnapshot } from "@/lib/query-snapshot";
import { GroupChatOverlay } from "@/components/group-chat-overlay";
import { GUEST_AUTH_PROVIDER, ReportDialog, type ReportTarget } from "@/components/report-dialog";
import { AudioShareWarning, useBrowserCanShareAudio } from "@/components/audio-share-warning";
import { PhoneRemoteNotice } from "@/components/phone-remote-notice";
import { BrowserSupportNotice } from "@/components/browser-support-notice";
import { HowToPlayButton } from "@/components/how-to-play";
import { AudioCheckRoute } from "@/components/audio-check/audio-check-route";
import { AUDIO_CHECK_GROUP_STATUS } from "@/lib/audio-check";
import { stopSongCapture } from "@/lib/song-capture";
import { LobbyPlayers } from "@/components/lobby/lobby-players";
import { AdminPlaylistButton, GuestPlaylist, PlaylistTierPanel } from "@/components/lobby/lobby-playlist-button";
import { LobbyCustomPicker } from "@/components/lobby/lobby-custom-picker";
import { LobbySettingsPanel, LobbySettingsSummary, type LobbySettings } from "@/components/lobby/lobby-settings-panel";
import { LeaveLobbyButton, MinimumPlayersDialog, PromoteMemberDialog, RemoveMemberDialog } from "@/components/lobby/lobby-dialogs";
import { LobbySongWarning } from "@/components/lobby/lobby-song-warning";
import { useGroupRealtime } from "@/hooks/use-group-realtime";
import { useGroupSongCheck } from "@/hooks/use-group-song-check";
import { endSession } from "@/lib/axios-instance";
import { useIsPhoneLobby, useLobbyOrbit } from "@/hooks/use-lobby-orbit";
import { MINIMUM_PLAYERS_TO_START, buildLobbyModel, clampWinCondition, memberName } from "@/lib/lobby-model";
import { PLAY_MODE_ROOM, isRoomPlayMode } from "@/lib/play-mode";
import { useGuestSessionRestore } from "@/hooks/use-guest-join";

const COPY_FEEDBACK_MILLISECONDS = 2_000;
const UNREAD_BADGE_MAXIMUM = 99;

type LobbyPanel = "tiers" | "customPlaylists" | "settings" | "chat" | "minimumPlayers";

const OUTLINE_BUTTON_CLASSES = "inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-border px-4 text-[13px] font-medium text-foreground transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:max-xl:text-sm xl:h-[34px] xl:px-3";
const START_SLOT_CLASSES = "flex h-14 w-full items-center justify-center gap-2 rounded-full font-display text-base max-md:h-12 max-md:w-auto max-md:min-w-0 max-md:flex-1 max-md:px-4 md:mt-10 md:w-[220px] md:very-short:mt-5 xl:h-12 xl:w-[200px]";

function mutationErrorMessage(error: unknown): string {
  if (typeof error === "object" && error !== null && "response" in error) {
    const response = (error as { response?: { data?: { message?: string } } }).response;
    if (response?.data?.message) {
      return response.data.message;
    }
  }
  return "Something went wrong. Try again.";
}

interface PageProps {
  params: Promise<{ groupId: string }>;
}

function useLobbyGroup(groupId: number, isEnabled: boolean) {
  return useGetGroup(groupId, { query: { retry: false, enabled: isEnabled } });
}

function LobbyLoadingState() {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-9 overflow-hidden">
      <div className="h-[104px] w-72 animate-pulse rounded-2xl bg-card" />
      <Loader2 className="size-8 animate-spin text-primary" aria-label="Loading group" />
    </div>
  );
}

// Read callback through a ref so search-param navigation runs only when searchParams change.
function PlaylistPreselectCapture({ onCapture }: { onCapture: (playlistId: number | null) => void }) {
  const searchParams = useSearchParams();
  const onCaptureReference = useRef(onCapture);

  useEffect(() => {
    onCaptureReference.current = onCapture;
  });

  useEffect(() => {
    const rawPlaylistId = searchParams.get("playlist");
    if (rawPlaylistId === null) {
      onCaptureReference.current(null);
      return;
    }
    const parsedPlaylistId = Number(rawPlaylistId);
    onCaptureReference.current(Number.isInteger(parsedPlaylistId) && parsedPlaylistId > 0 ? parsedPlaylistId : null);
  }, [searchParams]);

  return null;
}

// Stop any leftover audio check capture when returning to an open lobby.
export default function GroupLobbyPage({ params }: PageProps) {
  const { groupId: groupIdParam } = use(params);
  const groupId = Number(groupIdParam);
  const hasValidGroupId = Number.isInteger(groupId) && groupId > 0;
  const guestRestore = useGuestSessionRestore();
  const groupQuery = useLobbyGroup(groupId, hasValidGroupId && !guestRestore.isRestoring);
  const groupStatus = groupQuery.data?.status;
  useEffect(() => {
    if (groupStatus === "OPEN") stopSongCapture();
  }, [groupStatus]);
  if (guestRestore.isRestoring) return (
    <main data-lobby-screen="" className="flex h-full min-h-0 flex-col overflow-hidden">
      <LobbyLoadingState />
    </main>
  );
  if (groupStatus === AUDIO_CHECK_GROUP_STATUS) return <AudioCheckRoute groupId={groupId} />;
  return <GroupLobbyScreen groupId={groupId} groupQuery={groupQuery} />;
}

function GroupLobbyScreen({ groupId, groupQuery }: { groupId: number; groupQuery: ReturnType<typeof useLobbyGroup> }) {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const browserCanShareAudio = useBrowserCanShareAudio();
  const [isLinkCopied, setIsLinkCopied] = useState(false);
  const [panel, setPanel] = useState<LobbyPanel | null>(null);
  const [selectedTier, setSelectedTier] = useState<UpdateGroupSettingsRequestDifficultyTier>("MEDIUM");
  const [playlistSource, setPlaylistSource] = useState<"tier" | "custom">("tier");
  const [startError, setStartError] = useState("");
  const [startSessionError, setStartSessionError] = useState("");
  const [selectedPlaylistIds, setSelectedPlaylistIds] = useState<number[]>([]);
  const [settingsError, setSettingsError] = useState("");
  const isChatOpen = panel === "chat";
  const groupRealtime = useGroupRealtime(groupId, groupQuery.data !== undefined, isChatOpen);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const { data: currentUser } = useGetCurrentUser();
  const playlistsQuery = useGetUserPlaylists({ query: { retry: false } });
  const startSession = useStartGameSession();
  const leaveGroup = useLeaveGroup();
  const removeMember = useRemoveMember();
  const promoteMember = usePromoteMember1();
  const [memberPendingPromotion, setMemberPendingPromotion] = useState<MemberDTO | null>(null);
  const [promotionError, setPromotionError] = useState<string | null>(null);
  const [memberPendingRemoval, setMemberPendingRemoval] = useState<MemberDTO | null>(null);
  const updateSettings = useUpdateGroupSettings();
  const activeSessionQuery = useGetActiveSessionForGroup(groupId, {
    query: { enabled: groupQuery.data?.status === "LOCKED", retry: false },
  });

  const lobby = useMemo(() => buildLobbyModel(groupQuery.data, currentUser?.id), [currentUser?.id, groupQuery.data]);
  const { members, currentMember, isCurrentUserAdmin } = lobby;
  const songCheckQuery = useGroupSongCheck(groupId, groupQuery.data, isCurrentUserAdmin && groupQuery.data?.status === "OPEN");
  const isCurrentUserLoading = currentUser === undefined;
  const { setStage, arrangement } = useLobbyOrbit(members.length);
  const unreadChatCount = groupRealtime.unreadChatCount ?? 0;
  const isPhone = useIsPhoneLobby();

  useEffect(() => {
    if (!isLinkCopied) return;
    const timeout = window.setTimeout(() => setIsLinkCopied(false), COPY_FEEDBACK_MILLISECONDS);
    return () => window.clearTimeout(timeout);
  }, [isLinkCopied]);

  // Only redirect when LOCKED because activeSessionQuery keeps stale data after a game ends.
  const isGroupInGame = groupQuery.data?.status === "LOCKED";
  useEffect(() => {
    if (isGroupInGame && activeSessionQuery.data?.id) {
      router.replace(`/sessions/${activeSessionQuery.data.id}`);
    }
  }, [activeSessionQuery.data?.id, isGroupInGame, router]);

  function applyGroupResponse(group: GroupDetailDTO) {
    writeSnapshot(queryClient, getGetGroupQueryKey(groupId), group);
    writeSnapshot(queryClient, getGetActiveMembershipQueryKey(), group);
  }

  function refreshActiveMembership() {
    queryClient.invalidateQueries({ queryKey: getGetActiveMembershipQueryKey() });
  }

  function closePanel() {
    setPanel(null);
  }

  async function copyInviteLink() {
    const inviteCode = groupQuery.data?.inviteCode;
    if (!inviteCode) {
      return;
    }

    // Room players need no account, so their link opens the same screen as joining by code.
    const joinCode = groupQuery.data?.joinCode;
    const invitePath = joinCode && isRoomPlayMode(groupQuery.data?.playMode)
      ? `/join?code=${joinCode}`
      : `/groups/join/${inviteCode}`;
    await copyText(`${window.location.origin}${invitePath}`);
    setIsLinkCopied(true);
  }

  function handleStartGame() {
    if (members.length < MINIMUM_PLAYERS_TO_START) {
      setPanel("minimumPlayers");
      return;
    }
    setStartSessionError("");
    startSession.mutate(
      { groupId },
      {
        onSuccess: (group) => { applyGroupResponse(group); closePanel(); },
        onError: (error) => {
          const message = mutationErrorMessage(error);
          toast.error(message);
          setStartSessionError(message);
        },
      },
    );
  }

  function openTierPanel() {
    if (groupQuery.data?.difficultyTier) {
      setSelectedTier(groupQuery.data.difficultyTier);
    }
    setStartError("");
    setPanel("tiers");
  }

  function openCustomPicker() {
    setSelectedPlaylistIds(
      (groupQuery.data?.playlists ?? [])
        .map((playlist) => playlist.id)
        .filter((id): id is number => id !== undefined),
    );
    setStartError("");
    setPanel("customPlaylists");
  }

  function closePlaylistPanel() {
    closePanel();
    setStartError("");
  }

  const applyPlaylistPreselect = useCallback((playlistId: number | null) => {
    if (playlistId === null) {
      return;
    }
    setSelectedPlaylistIds([playlistId]);
    setStartError("");
    setPanel("customPlaylists");
    const params = new URLSearchParams(window.location.search);
    params.delete("playlist");
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [pathname, router]);

  function handleConfirmTier() {
    setStartError("");
    updateSettings.mutate(
      { groupId, data: { difficultyTier: selectedTier } },
      {
        onSuccess: (group) => {
          applyGroupResponse(group);
          setPlaylistSource("tier");
          closePanel();
        },
        onError: (error) => setStartError(mutationErrorMessage(error)),
      },
    );
  }

  function handleConfirmCustomSelection() {
    if (selectedPlaylistIds.length === 0) {
      return;
    }
    setStartError("");
    updateSettings.mutate(
      { groupId, data: { playlistIds: selectedPlaylistIds } },
      {
        onSuccess: (group) => {
          applyGroupResponse(group);
          setPlaylistSource("custom");
          closePanel();
        },
        onError: (error) => setStartError(mutationErrorMessage(error)),
      },
    );
  }

  function handleLeaveLobby() {
    leaveGroup.mutate(
      { groupId },
      {
        onSuccess: () => {
          // A guest has no account outside the lobby, so leaving it ends the guest session.
          if (currentUser?.provider === GUEST_AUTH_PROVIDER) {
            void endSession("/");
            return;
          }
          refreshActiveMembership();
          router.push("/playlists");
        },
        onError: (error) => toast.error(mutationErrorMessage(error)),
      },
    );
  }

  function handleConfirmRemoval() {
    const memberId = memberPendingRemoval?.id;
    setMemberPendingRemoval(null);
    if (memberId === undefined) {
      return;
    }
    removeMember.mutate(
      { groupId, memberId },
      {
        onSuccess: applyGroupResponse,
        onError: (error) => toast.error(mutationErrorMessage(error)),
      },
    );
  }

  function handleConfirmPromotion() {
    const memberId = memberPendingPromotion?.id;
    if (memberId === undefined || !isCurrentUserAdmin || promoteMember.isPending) {
      return;
    }
    setPromotionError(null);
    promoteMember.mutate({ groupId, memberId }, {
      onSuccess: (group) => {
        applyGroupResponse(group);
        closePanel();
        setMemberPendingPromotion(null);
        toast.success("Group admin transferred");
      },
      onError: (error) => setPromotionError(mutationErrorMessage(error)),
    });
  }

  function openSettings() {
    setSettingsError("");
    setPanel("settings");
  }

  function toggleChat() {
    setPanel((openPanel) => (openPanel === "chat" ? null : "chat"));
  }

  function storedSettings(): LobbySettings {
    const storedFixedDjMemberId = groupQuery.data?.fixedDjMemberId ?? undefined;
    const isStoredFixedDjStillMember = members.some((member) => member.id === storedFixedDjMemberId);
    return {
      playMode: groupQuery.data?.playMode ?? PLAY_MODE_ROOM,
      djMode: groupQuery.data?.djMode ?? "ROTATING",
      winConditionCardCount: clampWinCondition(lobby.winCardCount, lobby.maximumWinCards),
      fixedDjMemberId: isStoredFixedDjStillMember ? storedFixedDjMemberId : undefined,
    };
  }

  function saveSettings(settings: LobbySettings) {
    setSettingsError("");
    updateSettings.mutate(
      { groupId, data: settings },
      {
        onSuccess: (group) => {
          applyGroupResponse(group);
          closePanel();
          toast.success("Settings saved");
        },
        onError: (error) => {
          const message = mutationErrorMessage(error);
          setSettingsError(message);
          toast.error(message);
        },
      },
    );
  }

  function togglePlaylistSelected(playlistId: number | undefined) {
    if (playlistId === undefined) {
      return;
    }
    setSelectedPlaylistIds((currentIds) =>
      currentIds.includes(playlistId)
        ? currentIds.filter((id) => id !== playlistId)
        : [...currentIds, playlistId],
    );
  }

  if (!Number.isInteger(groupId) || groupId <= 0) {
    return <main className="p-10 text-destructive">This group link is invalid.</main>;
  }

  if (groupQuery.isLoading || isGroupInGame) {
    return (
      <main data-lobby-screen="" className="flex h-full min-h-0 flex-col overflow-hidden">
        <LobbyLoadingState />
      </main>
    );
  }

  const isRemovedFromGroup = !isCurrentUserLoading && !currentMember;
  const hasFatalGroupError = groupQuery.isError && (isForbiddenOrNotFoundError(groupQuery.error) || !groupQuery.data);
  if (hasFatalGroupError || !groupQuery.data || isRemovedFromGroup) {
    return (
      <main className="flex h-full min-h-0 items-center justify-center overflow-hidden p-8">
        <section className="max-w-md rounded-[20px] border-2 border-destructive bg-card p-6 text-center shadow-md">
          <h1 className="font-display text-2xl text-card-foreground">Group unavailable</h1>
          <p className="mt-3 text-sm text-muted-foreground">
            This group may have ended, or this account no longer has access to it.
          </p>
          <button
            type="button"
            onClick={() => router.push("/playlists")}
            className="mt-5 rounded-full bg-primary px-5 py-3 font-semibold text-primary-foreground"
          >
            Back to playlists
          </button>
        </section>
      </main>
    );
  }

  const isOrbit = arrangement.kind === "orbit";
  const isRoomMode = isRoomPlayMode(groupQuery.data.playMode);
  // Above the host button on a phone, and under the whole stage elsewhere so the ellipse stays wide.
  const notices = (
    <div className="flex max-w-full shrink-0 flex-col items-center gap-2 empty:hidden md:px-6 md:[&>*]:mb-4">
      {startSessionError ? (
        <p role="alert" className="text-sm font-semibold text-destructive">Could not start the game: {startSessionError}</p>
      ) : null}
      {isCurrentUserAdmin ? (
        <LobbySongWarning
          songCheck={songCheckQuery.data}
          hasChosenSongs={Boolean(groupQuery.data.difficultyTier) || Boolean(groupQuery.data.playlists?.length)}
          onChooseSongs={openCustomPicker}
        />
      ) : null}
      {isRoomMode ? null : <PhoneRemoteNotice className="shrink-0" />}
      {isRoomMode ? null : <BrowserSupportNotice />}
      {isRoomMode ? null : <AudioShareWarning canShareAudio={browserCanShareAudio} isDj={false} djCanShareAudio={undefined} />}
    </div>
  );

  return (
    <main data-lobby-screen="" className="relative flex h-full min-h-0 flex-col overflow-hidden">
      <Suspense fallback={null}>
        <PlaylistPreselectCapture onCapture={applyPlaylistPreselect} />
      </Suspense>
      <div
        ref={setStage}
        data-lobby-stage=""
        className={`relative flex min-h-0 flex-1 flex-col items-center overflow-y-auto overflow-x-hidden pb-3.5 md:justify-center-safe md:pb-0 ${isOrbit ? "" : "md:py-28"}`}
      >
        <header className="flex h-[76px] shrink-0 items-center justify-center max-md:h-12 md:absolute md:left-6 md:top-6 md:h-auto">
          <div data-orbit-obstacle="" className="flex items-center gap-1.5">
            <h1 className="text-sm font-semibold text-muted-foreground">Group Lobby</h1>
            <HowToPlayButton className="flex size-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:text-foreground">
              <CircleHelp className="size-4" aria-hidden="true" />
            </HowToPlayButton>
          </div>
        </header>
        <div className="relative shrink-0 md:absolute md:right-6 md:top-6 md:z-30">
          <div className="flex flex-col items-center gap-1.5 xl:gap-2">
            {isCurrentUserAdmin ? (
              <AdminPlaylistButton playlist={lobby.playlist} onOpen={openTierPanel} />
            ) : (
              <GuestPlaylist playlist={lobby.playlist} adminName={lobby.adminName} />
            )}
          </div>
          {panel === "tiers" ? (
            <div className="max-md:flex max-md:justify-center">
              <PlaylistTierPanel
                selectedTier={selectedTier}
                isTierSource={playlistSource === "tier"}
                isSaving={updateSettings.isPending}
                error={startError}
                onSelectTier={(tier) => { setSelectedTier(tier); setPlaylistSource("tier"); setStartError(""); }}
                onOpenCustom={openCustomPicker}
                onConfirm={handleConfirmTier}
                onClose={closePlaylistPanel}
              />
            </div>
          ) : null}
        </div>

        <section aria-label="Join code" className="flex shrink-0 flex-col items-center max-md:pt-2.5">
          <p data-orbit-obstacle="" className="whitespace-nowrap text-[13px] font-semibold uppercase leading-4 tracking-[3px] text-muted-foreground">Enter code to join</p>
          <p data-orbit-obstacle="" className="mt-[18px] whitespace-nowrap pl-2.5 font-display text-[min(40px,11vw)] leading-none tracking-[10px] max-md:mt-1.5 text-foreground md:mt-5 md:text-[96px] md:very-short:mt-3 md:very-short:text-[80px] xl:text-[104px] xl:very-short:text-[80px]">
            {groupQuery.data.joinCode ?? "----"}
          </p>
          <div data-orbit-obstacle="" className="mt-[22px] flex gap-2 max-md:mt-2.5 md:mt-8 md:very-short:mt-4 xl:mt-9 xl:very-short:mt-4">
            <button type="button" onClick={copyInviteLink} className={OUTLINE_BUTTON_CLASSES}>
              <Copy className="size-3.5" aria-hidden="true" />
              {isLinkCopied ? "Copied" : "Copy link"}
            </button>
            <button type="button" onClick={toggleChat} aria-label={unreadChatCount > 0 ? `Chat, ${unreadChatCount} unread` : "Chat"} className={`${OUTLINE_BUTTON_CLASSES} ${isChatOpen ? "border-primary text-primary" : ""}`}>
              <MessageCircle className="size-3.5" aria-hidden="true" />
              Chat
              {unreadChatCount > 0 ? <span className="h-4 min-w-4 rounded-full bg-destructive px-1 text-xs font-semibold leading-4 text-[#11111b] tabular-nums">{Math.min(unreadChatCount, UNREAD_BADGE_MAXIMUM)}</span> : null}
            </button>
            <button type="button" onClick={openSettings} className={OUTLINE_BUTTON_CLASSES}>
              <Settings className="size-3.5" aria-hidden="true" />
              Settings
            </button>
          </div>
          <p role="status" className="sr-only">{isLinkCopied ? "Invite link copied" : ""}</p>
          <p className="sr-only">{lobby.playModeSummary}</p>
          {lobby.djModeSummary ? <p className="sr-only">{lobby.djModeSummary}</p> : null}
        </section>

        <LobbyPlayers
          capacity={lobby.capacity}
          members={members}
          currentUserId={currentUser?.id}
          arrangement={arrangement}
          onRemove={isCurrentUserAdmin ? setMemberPendingRemoval : undefined}
          onPromote={isCurrentUserAdmin ? setMemberPendingPromotion : undefined}
          onReport={currentUser && currentUser.provider !== GUEST_AUTH_PROVIDER
            ? (member) => setReportTarget({ type: "user", userId: member.userId as number, name: memberName(member) })
            : undefined}
        />

        <div className="mt-auto flex w-full max-w-[420px] shrink-0 flex-row flex-wrap items-center justify-center gap-2.5 px-4 pt-1 md:contents">
          {isPhone ? notices : null}
          {isCurrentUserLoading ? null : isCurrentUserAdmin ? (
            <button
              type="button"
              data-orbit-obstacle=""
              onClick={handleStartGame}
              disabled={startSession.isPending || groupQuery.data.status !== "OPEN"}
              className={`${START_SLOT_CLASSES} shrink-0 cursor-pointer bg-primary text-primary-foreground shadow-[0_8px_20px_rgba(0,0,0,0.3)] disabled:cursor-not-allowed disabled:opacity-60`}
            >
              {startSession.isPending ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4 fill-current" />}
              Start game
            </button>
          ) : (
            <p role="status" data-orbit-obstacle="" className={`${START_SLOT_CLASSES} shrink-0 border-2 border-dashed border-border px-4 text-muted-foreground max-md:text-sm md:w-auto md:max-w-[360px] md:px-6 xl:w-auto`}>
              <span className="truncate">Waiting for {lobby.adminName}</span>
            </p>
          )}
          <LeaveLobbyButton isPending={leaveGroup.isPending} onConfirm={handleLeaveLobby} />
        </div>
      </div>

      {isPhone ? null : notices}

      {panel === "customPlaylists" ? (
        <LobbyCustomPicker
          playlists={playlistsQuery.data ?? []}
          isLoading={playlistsQuery.isLoading}
          isLoadFailed={playlistsQuery.isError}
          selectedPlaylistIds={selectedPlaylistIds}
          isSaving={updateSettings.isPending}
          error={startError}
          onToggle={togglePlaylistSelected}
          onConfirm={handleConfirmCustomSelection}
          onBack={() => setPanel("tiers")}
          onClose={closePlaylistPanel}
        />
      ) : null}
      {panel === "settings" ? (
        isCurrentUserAdmin ? (
          <LobbySettingsPanel
            initialSettings={storedSettings()}
            members={members}
            maximumWinCards={lobby.maximumWinCards}
            isSaving={updateSettings.isPending}
            error={settingsError}
            remotePlayModeAllowed={currentUser?.remotePlayModeAllowed ?? false}
            onSave={saveSettings}
            onClose={closePanel}
          />
        ) : (
          <LobbySettingsSummary playModeSummary={lobby.playModeSummary} djModeSummary={lobby.djModeSummary} winCardCount={lobby.winCardCount} onClose={closePanel} />
        )
      ) : null}
      {isChatOpen ? (
        <div className="absolute bottom-3 left-3 z-40 md:left-6">
          <GroupChatOverlay
            groupId={groupId}
            connectionState={groupRealtime.connectionState}
            sendChat={groupRealtime.sendChat}
            onClose={closePanel}
            floating
          />
        </div>
      ) : null}

      <RemoveMemberDialog member={memberPendingRemoval} onConfirm={handleConfirmRemoval} onClose={() => setMemberPendingRemoval(null)} />
      <PromoteMemberDialog
        member={memberPendingPromotion}
        isPending={promoteMember.isPending}
        error={promotionError}
        onConfirm={handleConfirmPromotion}
        onClose={() => { setPromotionError(null); setMemberPendingPromotion(null); }}
      />
      {reportTarget ? <ReportDialog target={reportTarget} onClose={() => setReportTarget(null)} /> : null}
      <MinimumPlayersDialog isOpen={panel === "minimumPlayers"} onClose={closePanel} />
    </main>
  );
}
