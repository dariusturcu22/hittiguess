"use client";

import { use, useCallback, useEffect, useMemo, useRef, useState, Suspense } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Check, Copy, Link as LinkIcon, Loader2, MessageCircle, Play, Settings, CircleHelp } from "lucide-react";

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
import { useGetCurrentUser } from "@/hooks/generated/user-management/user-management";
import { useGetActiveSessionForGroup } from "@/hooks/generated/game-session/game-session";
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
import { AdminPlaylistButton, GuestPlaylist } from "@/components/lobby/lobby-playlist-button";
import { LobbySongPicker } from "@/components/lobby/lobby-song-picker";
import { LobbySettingsPanel, LobbySettingsSummary, type LobbySettings } from "@/components/lobby/lobby-settings-panel";
import { LeaveLobbyButton, MinimumPlayersDialog, PromoteMemberDialog, RemoveMemberDialog } from "@/components/lobby/lobby-dialogs";
import { LobbySongWarning } from "@/components/lobby/lobby-song-warning";
import { TvLobby } from "@/components/tv/tv-lobby";
import { useGroupRealtime } from "@/hooks/use-group-realtime";
import { useGroupSongCheck } from "@/hooks/use-group-song-check";
import { endSession } from "@/lib/axios-instance";
import { useIsPhoneLobby, useLobbyOrbit } from "@/hooks/use-lobby-orbit";
import { MINIMUM_PLAYERS_TO_START, buildLobbyModel, clampWinCondition, memberName } from "@/lib/lobby-model";
import { PLAY_ROUTE } from "@/lib/app-routes";
import { PLAY_MODE_ROOM, isRoomPlayMode } from "@/lib/play-mode";
import { useGuestSessionRestore } from "@/hooks/use-guest-join";

const COPY_FEEDBACK_MILLISECONDS = 2_000;
const COPY_ERROR_MESSAGE = "Couldn't copy the link. Try again.";
const UNREAD_BADGE_MAXIMUM = 99;

type LobbyPanel = "songs" | "settings" | "chat" | "minimumPlayers";

const OUTLINE_BUTTON_CLASSES = "inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-border px-4 text-[13px] font-medium text-foreground transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:h-auto max-md:min-h-11 max-md:border-2 max-md:bg-card max-md:px-3 max-md:text-sm max-md:font-semibold max-md:shadow-[2px_3px_0_var(--shadow-color)] max-[300px]:px-2 max-[300px]:text-[13px] md:max-xl:text-sm xl:h-[34px] xl:px-3";
const COPIED_BUTTON_CLASSES = "!border-green !bg-green !text-green-foreground";
const START_SLOT_CLASSES = "flex h-14 w-full items-center justify-center gap-2 rounded-full font-display text-base max-md:h-auto max-md:min-h-12 max-md:w-auto max-md:min-w-0 max-md:flex-[1.5] max-md:px-3 max-md:text-[15px] max-[300px]:text-xs md:mt-10 md:w-[220px] md:very-short:mt-5 xl:h-12 xl:w-[200px]";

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
      <Loader2 className="size-8 animate-spin text-primary" aria-label="Loading lobby" />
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
  const [startSessionError, setStartSessionError] = useState("");
  const [preselectedPlaylistId, setPreselectedPlaylistId] = useState<number | null>(null);
  const [requestedPlaylistId, setRequestedPlaylistId] = useState<number | null>(null);
  const savedPlaylistRequestReference = useRef<number | null>(null);
  const [settingsError, setSettingsError] = useState("");
  const isChatOpen = panel === "chat";
  const groupRealtime = useGroupRealtime(groupId, groupQuery.data !== undefined, isChatOpen);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const { data: currentUser } = useGetCurrentUser();
  const startSession = useStartGameSession();
  const leaveGroup = useLeaveGroup();
  const removeMember = useRemoveMember();
  const promoteMember = usePromoteMember1();
  const [memberPendingPromotion, setMemberPendingPromotion] = useState<MemberDTO | null>(null);
  const [promotionError, setPromotionError] = useState<string | null>(null);
  const [memberPendingRemoval, setMemberPendingRemoval] = useState<MemberDTO | null>(null);
  const updateSettings = useUpdateGroupSettings();
  const activeSessionQuery = useGetActiveSessionForGroup(groupId, {
    query: { enabled: groupQuery.data?.status === "LOCKED", retry: false, staleTime: 0 },
  });
  // The cache can hold the previous game, so only an answer from this visit opens a game.
  const isActiveSessionFresh = activeSessionQuery.isSuccess && activeSessionQuery.isFetchedAfterMount && !activeSessionQuery.isFetching;
  const activeSessionId = isActiveSessionFresh ? activeSessionQuery.data.id : undefined;

  const lobby = useMemo(() => buildLobbyModel(groupQuery.data, currentUser?.id), [currentUser?.id, groupQuery.data]);
  const { members, players, tvMember, currentMember, isCurrentUserAdmin } = lobby;
  const songCheckQuery = useGroupSongCheck(groupId, groupQuery.data, isCurrentUserAdmin && groupQuery.data?.status === "OPEN");
  const isCurrentUserLoading = currentUser === undefined;
  const { setStage, arrangement } = useLobbyOrbit(players.length);
  const unreadChatCount = groupRealtime.unreadChatCount ?? 0;
  const isPhone = useIsPhoneLobby();

  useEffect(() => {
    if (!isLinkCopied) return;
    const timeout = window.setTimeout(() => setIsLinkCopied(false), COPY_FEEDBACK_MILLISECONDS);
    return () => window.clearTimeout(timeout);
  }, [isLinkCopied]);

  const isGroupInGame = groupQuery.data?.status === "LOCKED";
  const isTv = tvMember !== undefined && tvMember.id === currentMember?.id;
  useEffect(() => {
    if (isGroupInGame && activeSessionId) {
      router.replace(`/sessions/${activeSessionId}${isTv ? "/tv" : ""}`);
    }
  }, [activeSessionId, isGroupInGame, isTv, router]);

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
    const copied = await copyText(`${window.location.origin}${invitePath}`);
    if (!copied) {
      toast.error(COPY_ERROR_MESSAGE);
      return;
    }
    setIsLinkCopied(true);
  }

  function handleStartGame() {
    if (players.length < MINIMUM_PLAYERS_TO_START) {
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

  function openSongPicker() {
    setPreselectedPlaylistId(null);
    setPanel("songs");
  }

  const applyPlaylistPreselect = useCallback((playlistId: number | null) => {
    if (playlistId === null) {
      return;
    }
    setRequestedPlaylistId(playlistId);
    const params = new URLSearchParams(window.location.search);
    params.delete("playlist");
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [pathname, router]);

  // Play on a playlist saves it in the lobby. The pop-up opens only when that fails.
  const canSaveRequestedPlaylist = isCurrentUserAdmin && groupQuery.data?.status === "OPEN";
  const saveRequestedPlaylistReference = useRef<(playlistId: number) => void>(() => {});
  useEffect(() => {
    saveRequestedPlaylistReference.current = (playlistId) => updateSettings.mutate(
      { groupId, data: { playlistIds: [playlistId] } },
      {
        onSuccess: applyGroupResponse,
        onError: () => {
          setPreselectedPlaylistId(playlistId);
          setPanel("songs");
        },
      },
    );
  });
  useEffect(() => {
    if (requestedPlaylistId === null || !canSaveRequestedPlaylist) return;
    if (savedPlaylistRequestReference.current === requestedPlaylistId) return;
    savedPlaylistRequestReference.current = requestedPlaylistId;
    saveRequestedPlaylistReference.current(requestedPlaylistId);
  }, [canSaveRequestedPlaylist, requestedPlaylistId]);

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
          router.push(PLAY_ROUTE);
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
        toast.success("Host changed");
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
      tvEnabled: tvMember !== undefined,
      tvMemberId: tvMember?.id,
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

  if (!Number.isInteger(groupId) || groupId <= 0) {
    return <main className="p-10 text-destructive">This lobby link is invalid.</main>;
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
          <h1 className="font-display text-2xl text-card-foreground">Lobby unavailable</h1>
          <p className="mt-3 text-sm text-muted-foreground">
            This lobby is closed, or you are not in it.
          </p>
          <button
            type="button"
            onClick={() => router.push(PLAY_ROUTE)}
            className="mt-5 rounded-full bg-primary px-5 py-3 font-semibold text-primary-foreground"
          >
            Back to Play
          </button>
        </section>
      </main>
    );
  }

  if (isTv) return <TvLobby groupId={groupId} joinCode={groupQuery.data.joinCode} players={players} />;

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
          onChooseSongs={openSongPicker}
        />
      ) : null}
      {isRoomMode ? null : <PhoneRemoteNotice isFoldable className="shrink-0" />}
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
        className={`relative flex min-h-0 flex-1 flex-col items-center overflow-y-auto overflow-x-hidden max-md:justify-between max-md:gap-2 max-md:px-4 ${isRoomMode ? "max-md:pt-[18px]" : "max-md:pt-7"} md:justify-center-safe ${isOrbit ? "" : "md:py-28"}`}
      >
        <div className={`flex w-full shrink-0 flex-col items-center gap-2 md:contents ${isRoomMode ? "" : "max-[300px]:gap-4"}`}>
        <header className="flex shrink-0 items-center justify-center max-[300px]:self-start md:absolute md:left-6 md:top-6">
          <div data-orbit-obstacle="" className="relative flex items-center gap-1.5">
            <h1 className="text-sm font-semibold text-muted-foreground max-md:text-[15px] max-md:font-bold max-md:text-foreground">Lobby</h1>
            <HowToPlayButton className="flex size-8 max-md:absolute max-md:left-full max-md:size-11 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:text-foreground">
              <CircleHelp className="size-4" aria-hidden="true" />
            </HowToPlayButton>
          </div>
        </header>
        <div className="relative max-w-full shrink-0 md:absolute md:right-6 md:top-6 md:z-30">
          <div className="flex max-w-full flex-col items-center gap-1.5 xl:gap-2">
            {isCurrentUserAdmin ? (
              <AdminPlaylistButton playlist={lobby.playlist} onOpen={openSongPicker} />
            ) : (
              <GuestPlaylist playlist={lobby.playlist} adminName={lobby.adminName} />
            )}
          </div>
        </div>
        </div>

        <section aria-label="Join code" className="flex shrink-0 flex-col items-center max-md:contents">
          <div className="flex shrink-0 flex-col items-center md:contents">
          <p data-orbit-obstacle="" className="whitespace-nowrap text-[13px] font-semibold uppercase leading-4 tracking-[3px] text-muted-foreground max-md:text-[15px] max-md:font-bold max-md:normal-case max-md:leading-[21px] max-md:tracking-normal">Game code</p>
          <p data-orbit-obstacle="" className="mt-[18px] whitespace-nowrap pl-2.5 font-display text-[min(42px,11vw)] leading-none tracking-[10px] max-md:mt-1 text-foreground md:mt-5 md:text-[96px] md:very-short:mt-3 md:very-short:text-[80px] xl:text-[104px] xl:very-short:text-[80px]">
            {groupQuery.data.joinCode ?? "----"}
          </p>
          </div>
          <div data-orbit-obstacle="" className="flex shrink-0 flex-wrap justify-center gap-2 md:mt-8 md:very-short:mt-4 xl:mt-9 xl:very-short:mt-4">
            <button type="button" onClick={copyInviteLink} data-copied={isLinkCopied || undefined} className={`${OUTLINE_BUTTON_CLASSES} ${isLinkCopied ? COPIED_BUTTON_CLASSES : ""}`}>
              {isLinkCopied
                ? <Check className="size-3.5 max-md:size-[18px] animate-in zoom-in-50 duration-200" strokeWidth={3} aria-hidden="true" />
                : <>
                  <LinkIcon className="size-[18px] md:hidden" aria-hidden="true" />
                  <Copy className="size-3.5 max-md:hidden" aria-hidden="true" />
                </>}
              {/* Both texts share one place, so the buttons beside it do not move. */}
              <span className="grid">
                <span aria-hidden={isLinkCopied || undefined} className={`col-start-1 row-start-1 ${isLinkCopied ? "invisible" : ""}`}>Copy link</span>
                {isLinkCopied ? <span className="col-start-1 row-start-1">Copied!</span> : null}
              </span>
            </button>
            <button type="button" onClick={toggleChat} aria-label={unreadChatCount > 0 ? `Chat, ${unreadChatCount} unread` : "Chat"} className={`${OUTLINE_BUTTON_CLASSES} ${isChatOpen ? "border-primary text-primary" : ""}`}>
              <MessageCircle className="size-3.5 max-md:size-[18px]" aria-hidden="true" />
              Chat
              {unreadChatCount > 0 ? <span className="h-4 min-w-4 rounded-full bg-destructive px-1 text-xs font-semibold leading-4 text-[#11111b] tabular-nums">{Math.min(unreadChatCount, UNREAD_BADGE_MAXIMUM)}</span> : null}
            </button>
            <button type="button" onClick={openSettings} className={OUTLINE_BUTTON_CLASSES}>
              <Settings className="size-3.5 max-md:size-[18px]" aria-hidden="true" />
              Settings
            </button>
          </div>
          <p role="status" className="sr-only">{isLinkCopied ? "Invite link copied" : ""}</p>
          <p className="sr-only">{lobby.playModeSummary}</p>
          {lobby.djModeSummary ? <p className="sr-only">{lobby.djModeSummary}</p> : null}
          {lobby.tvSummary ? <p className="sr-only">{lobby.tvSummary}</p> : null}
        </section>

        <LobbyPlayers
          capacity={lobby.capacity}
          members={players}
          currentUserId={currentUser?.id}
          arrangement={arrangement}
          onRemove={isCurrentUserAdmin ? setMemberPendingRemoval : undefined}
          onPromote={isCurrentUserAdmin ? setMemberPendingPromotion : undefined}
          onReport={currentUser && currentUser.provider !== GUEST_AUTH_PROVIDER
            ? (member) => setReportTarget({ type: "user", userId: member.userId as number, name: memberName(member) })
            : undefined}
        />

        {isPhone ? notices : null}

        {/* The start button stays in view while a crowded or enlarged lobby scrolls behind it. */}
        <div className="-mx-4 flex shrink-0 items-stretch gap-2.5 self-stretch bg-background px-[max(1rem,calc(50%-210px))] pb-3.5 pt-1 max-md:sticky max-md:bottom-0 max-md:z-20 md:contents">
          {isCurrentUserLoading ? null : isCurrentUserAdmin ? (
            <button
              type="button"
              data-orbit-obstacle=""
              onClick={handleStartGame}
              disabled={startSession.isPending || groupQuery.data.status !== "OPEN"}
              className={`${START_SLOT_CLASSES} shrink-0 cursor-pointer bg-primary text-primary-foreground shadow-[0_8px_20px_rgba(0,0,0,0.3)] disabled:cursor-not-allowed disabled:opacity-60`}
            >
              {startSession.isPending ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4 fill-current max-md:hidden" />}
              Start game
            </button>
          ) : (
            <p role="status" data-orbit-obstacle="" className={`${START_SLOT_CLASSES} shrink-0 border-2 border-dashed border-border px-4 text-muted-foreground max-md:px-2 max-md:text-sm max-[300px]:font-sans max-[300px]:text-xs max-[300px]:font-semibold md:w-auto md:max-w-[360px] md:px-6 xl:w-auto`}>
              <span className="truncate max-md:line-clamp-2 max-md:whitespace-normal max-md:text-center max-md:leading-tight">Waiting for {lobby.adminName}</span>
            </p>
          )}
          <LeaveLobbyButton isPending={leaveGroup.isPending} onConfirm={handleLeaveLobby} />
        </div>
      </div>

      {isPhone ? null : notices}

      {isCurrentUserAdmin ? (
        <LobbySongPicker
          isOpen={panel === "songs"}
          groupId={groupId}
          group={groupQuery.data}
          preselectedPlaylistId={preselectedPlaylistId}
          onSaved={(group) => { applyGroupResponse(group); closePanel(); }}
          onClose={closePanel}
        />
      ) : null}
      {panel === "settings" ? (
        isCurrentUserAdmin ? (
          <LobbySettingsPanel
            initialSettings={storedSettings()}
            members={members}
            isSaving={updateSettings.isPending}
            error={settingsError}
            remotePlayModeAllowed={currentUser?.remotePlayModeAllowed ?? false}
            onSave={saveSettings}
            onClose={closePanel}
          />
        ) : (
          <LobbySettingsSummary playModeSummary={lobby.playModeSummary} djModeSummary={lobby.djModeSummary} tvSummary={lobby.tvSummary} winCardCount={lobby.winCardCount} onClose={closePanel} />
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
