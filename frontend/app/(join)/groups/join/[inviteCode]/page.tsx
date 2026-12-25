"use client";

import { use, useState } from "react";
import Link from "next/link";
import type { AxiosError } from "axios";
import { ArrowRight, Pencil, UsersRound } from "lucide-react";

import { Button } from "@/components/shadcn/button";
import { Input } from "@/components/shadcn/input";
import { Label } from "@/components/shadcn/label";
import { PublicHeader } from "@/components/public-header";
import { PhoneRemoteNotice } from "@/components/phone-remote-notice";
import { RejoinDialog } from "@/components/rejoin-dialog";
import { useHeldSeat } from "@/hooks/use-held-seat";
import { GUEST_AUTH_PROVIDER } from "@/components/report-dialog";
import { useRouter } from "next/navigation";
import { useGetCurrentUser } from "@/hooks/generated/user-management/user-management";
import { useGroupInvitePreview } from "@/hooks/use-group-invite-preview";
import { useCreateGroupAndOpen } from "@/hooks/use-create-group-and-open";
import { maximumGroupMembers } from "@/lib/lobby-model";
import { isRoomPlayMode } from "@/lib/play-mode";
import {
  useGetActiveMembership,
  useJoinGroup,
} from "@/hooks/generated/group-management/group-management";
import { pluralize } from "@/lib/pluralize";
import { safeAvatarPreviewUrl } from "@/lib/safe-avatar-url";

interface PageProps {
  params: Promise<{ inviteCode: string }>;
}

interface JoinFailure {
  status: number;
  message: string;
}

interface JoinErrorBody {
  message?: string;
  displayName?: string;
  avatarUrl?: string;
}

const BAD_REQUEST_STATUS = 400;
const NOT_FOUND_STATUS = 404;
const CONFLICT_STATUS = 409;
const DISPLAY_NAME_MAX_LENGTH = 30;
const INVALID_INVITE_MESSAGE = "That invite link isn’t valid.";
const GENERIC_JOIN_ERROR_MESSAGE = "Something went wrong. Try again.";
const SLOT_COLORS = [
  "var(--pub-lavender)",
  "var(--pub-yellow)",
  "var(--pub-teal)",
  "var(--pub-red)",
  "var(--pub-peach)",
  "var(--pub-green)",
  "var(--pub-blue)",
  "var(--pub-pink)",
];

// A caller who belongs to another group is refused by the cross-group check before
// the removed, started, and full checks, so a conflict only carries a leave
// action when the caller has a membership to leave.
function joinFailureFromError(joinError: unknown): JoinFailure {
  const response = (joinError as AxiosError<JoinErrorBody>).response;
  const status = response?.status;
  if (status === BAD_REQUEST_STATUS) {
    const identityProblem = response?.data?.displayName ?? response?.data?.avatarUrl;
    if (identityProblem) {
      return { status, message: identityProblem };
    }
  }
  if (status === CONFLICT_STATUS) {
    return { status, message: response?.data?.message ?? GENERIC_JOIN_ERROR_MESSAGE };
  }
  return { status: status ?? NOT_FOUND_STATUS, message: INVALID_INVITE_MESSAGE };
}

export default function JoinGroupPage({ params }: PageProps) {
  const { inviteCode } = use(params);
  const router = useRouter();
  const { openGroup } = useCreateGroupAndOpen();

  const { data: currentUser, isLoading: isCurrentUserLoading, isError: isCurrentUserError } = useGetCurrentUser({
    query: { retry: false },
    request: { skipAuthRedirect: true },
  });
  const { mutate: joinGroup, isPending, isSuccess: isJoined } = useJoinGroup();
  const [isReplacingGroup, setIsReplacingGroup] = useState(false);
  const isLeavingGroup = isPending && isReplacingGroup;
  const { data: activeMembership } = useGetActiveMembership({
    query: { enabled: Boolean(currentUser), retry: false },
    request: { skipAuthRedirect: true },
  });
  const { data: invitePreview, isError: isInvitePreviewError } = useGroupInvitePreview(inviteCode);

  const [displayNameDraft, setDisplayNameDraft] = useState<string | null>(null);
  const [avatarUrlDraft, setAvatarUrlDraft] = useState<string | null>(null);
  const displayName = displayNameDraft ?? currentUser?.username ?? "";
  const avatarUrl = avatarUrlDraft ?? currentUser?.imageUrl ?? "";
  const previewAvatarUrl = safeAvatarPreviewUrl(avatarUrl);
  const [isEditingIdentity, setIsEditingIdentity] = useState(false);
  const [joinFailure, setJoinFailure] = useState<JoinFailure | null>(null);

  const { seat, dismissSeat } = useHeldSeat({
    currentUser,
    isSuppressed: Boolean(isPending || isJoined),
    isAskedFor: (group) => group.inviteCode === inviteCode,
  });

  const submitJoin = (replaceCurrentGroup = false) => {
    const trimmedName = displayName.trim();
    const changedFromAccountName =
      trimmedName && trimmedName !== currentUser?.username;
    const changedFromAccountAvatar =
      avatarUrl.trim() && avatarUrl.trim() !== currentUser?.imageUrl;

    setIsReplacingGroup(replaceCurrentGroup);
    joinGroup(
      {
        data: {
          inviteCode,
          displayName: changedFromAccountName ? trimmedName : undefined,
          avatarUrl: changedFromAccountAvatar ? avatarUrl.trim() : undefined,
          ...(replaceCurrentGroup ? { replaceCurrentGroup: true } : {}),
        },
      },
      {
        onSuccess: (group) => {
          setIsReplacingGroup(false);
          setJoinFailure(null);
          openGroup(group.id, undefined, group);
        },
        onError: (joinError) => {
          setIsReplacingGroup(false);
          setJoinFailure(joinFailureFromError(joinError));
        },
      },
    );
  };

  const handleJoin = () => {
    if (!inviteCode.trim()) {
      setJoinFailure({ status: NOT_FOUND_STATUS, message: INVALID_INVITE_MESSAGE });
      return;
    }
    setJoinFailure(null);
    submitJoin(false);
  };

  const handleLeaveAndRetry = () => {
    const currentGroupId = activeMembership?.id;
    if (currentGroupId === undefined) {
      return;
    }
    submitJoin(true);
  };

  const avatarInitial =
    displayName.trim().charAt(0).toUpperCase() ||
    currentUser?.username?.trim().charAt(0).toUpperCase() ||
    "?";
  const memberCount = invitePreview?.memberCount ?? 0;
  const lobbySlotCount = maximumGroupMembers(invitePreview?.playMode);
  const isCrowdedLobby = lobbySlotCount > SLOT_COLORS.length;
  const slotSizeClass = isCrowdedLobby ? "size-9 sm:size-12 lg:size-14" : "size-16 sm:size-24 lg:size-[104px]";

  if (isInvitePreviewError) {
    return (
      <div className="pub-screen min-h-dvh">
        <span
          aria-hidden="true"
          className="pub-blob h-[260px] w-[260px] -top-[120px] -end-[90px] md:h-[440px] md:w-[440px] md:-top-[220px] md:-end-[150px]"
          style={{ background: "var(--pub-red)", opacity: 0.85 }}
        />
        <PublicHeader />

        <main className="pub-main-center">
          <div className="pub-badge-circle" style={{ background: "var(--pub-red)" }} aria-hidden="true">
            <UsersRound className="size-10" />
          </div>
          <h1 className="pub-h1 text-[28px] md:text-[36px]">
            This invite link is no longer valid
          </h1>
          <p className="pub-prose text-base text-muted-foreground">
            The group may have ended or the link revoked. Ask the host for a fresh one.
          </p>
          <Link href="/" className="pub-btn pub-btn-primary">
            Back to home
          </Link>
        </main>
      </div>
    );
  }

  return (
    <div className="pub-screen min-h-dvh">
      <span
        aria-hidden="true"
        className="pub-blob h-[260px] w-[260px] -top-[140px] -start-[100px] md:h-[600px] md:w-[600px] md:-top-[250px] md:-start-[200px]"
        style={{ background: "var(--pub-green)", opacity: 0.22 }}
      />
      <span
        aria-hidden="true"
        className="pub-blob h-[220px] w-[220px] -top-[110px] -end-[80px] md:h-[440px] md:w-[440px] md:-top-[220px] md:-end-[150px]"
        style={{ background: "var(--pub-green)", opacity: 0.9 }}
      />
      <PublicHeader />

      <main className="pub-main-split">
        <div className="flex flex-col items-center gap-6 text-center">
          <div
            data-testid="lobby-slots"
            className={isCrowdedLobby ? "grid grid-cols-8 gap-1.5 sm:gap-3" : "grid grid-cols-4 gap-3 sm:gap-6"}
            aria-hidden="true"
          >
            {Array.from({ length: lobbySlotCount }, (_, slotIndex) => {
              const isFilled = slotIndex < memberCount;
              const slotColor = SLOT_COLORS[slotIndex % SLOT_COLORS.length];
              return (
                <span
                  key={slotIndex}
                  className={
                    isFilled
                      ? `flex ${slotSizeClass} items-center justify-center rounded-full border-4 border-[var(--pub-card-ink)] text-[var(--pub-card-ink)] shadow-[4px_4px_0_var(--shadow-color)]`
                      : `flex ${slotSizeClass} rounded-full border-[3px] border-dashed border-border`
                  }
                  style={isFilled ? { background: slotColor } : undefined}
                >
                  {isFilled ? <UsersRound className={isCrowdedLobby ? "size-4 sm:size-6" : "size-7 sm:size-9"} /> : null}
                </span>
              );
            })}
          </div>
          <div className="flex flex-col gap-1">
            <b className="font-display text-lg text-[var(--primary)] tabular-nums">
              {invitePreview ? `${pluralize(memberCount, "member")}` : "Group Lobby"}
            </b>
            <span className="text-sm text-muted-foreground">
              Join this group to play together
            </span>
          </div>
        </div>

        <div className="pub-auth-col">
          <h1 className="pub-h1 text-center text-[32px] md:text-[40px]">
            You&rsquo;re invited
          </h1>

          {invitePreview && !isRoomPlayMode(invitePreview.playMode) ? (
            <PhoneRemoteNotice className="w-full" />
          ) : null}

          <div className="w-full space-y-3">
            <div className="flex items-end gap-3.5 w-full">
              <button
                type="button"
                onClick={() => setIsEditingIdentity((previousValue) => !previousValue)}
                aria-label="Change picture"
                title="Customize how you appear in this group"
                className="relative flex size-[72px] shrink-0 items-center justify-center rounded-full border-[3px] border-border-strong bg-primary"
              >
                {previewAvatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={previewAvatarUrl}
                    alt=""
                    className="size-full rounded-full object-cover"
                  />
                ) : (
                  <span className="avatar-initial font-display text-xl text-primary-foreground">
                    {avatarInitial}
                  </span>
                )}
                <span className="absolute -end-1 -bottom-1 flex size-7 items-center justify-center rounded-full border-[3px] border-background bg-primary text-primary-foreground">
                  <Pencil className="size-3.5" aria-hidden="true" />
                </span>
              </button>

              <div className="pub-field flex-1">
                <Label htmlFor="group-join-display-name" className="text-xs font-semibold text-muted-foreground ps-4">
                  Join as
                </Label>
                <Input
                  id="group-join-display-name"
                  value={displayName}
                  onChange={(event) => setDisplayNameDraft(event.target.value)}
                  maxLength={DISPLAY_NAME_MAX_LENGTH}
                  className="pub-input"
                />
              </div>
            </div>

            {isEditingIdentity ? (
              <div className="pub-field">
                <Label htmlFor="group-join-avatar-url" className="text-xs font-semibold text-muted-foreground ps-4">
                  Avatar URL (optional)
                </Label>
                <Input
                  id="group-join-avatar-url"
                  dir="ltr"
                  value={avatarUrl}
                  onChange={(event) => setAvatarUrlDraft(event.target.value)}
                  placeholder="https://..."
                  className="pub-input"
                />
                {avatarUrl ? (
                  <p className="truncate px-4 text-xs text-muted-foreground">
                    Preview URL: <bdi>{avatarUrl}</bdi>
                  </p>
                ) : null}
              </div>
            ) : null}

            <p className="pub-prose text-xs leading-relaxed text-muted-foreground text-center">
              Defaults to your account name and picture. Edit either one to use a
              different name or picture in this group.
            </p>
          </div>

          {joinFailure ? (
            <p role="alert" className="pub-banner">{joinFailure.message}</p>
          ) : null}

          {joinFailure?.status === CONFLICT_STATUS && activeMembership?.id !== undefined ? (
            <Button
              variant="secondary"
              className="pub-btn pub-btn-secondary pub-btn-wide"
              onClick={handleLeaveAndRetry}
              disabled={isLeavingGroup}
            >
              {isLeavingGroup ? "Leaving…" : "Leave your current group and join this one"}
            </Button>
          ) : null}

          {isCurrentUserError && !isCurrentUserLoading ? (
            <Link
              href={`/login?returnTo=${encodeURIComponent(`/groups/join/${inviteCode}`)}`}
              className="pub-btn pub-btn-primary pub-btn-wide"
            >
              <ArrowRight className="size-4" aria-hidden="true" />
              Log in to join
            </Link>
          ) : (
            <Button
              className="pub-btn pub-btn-primary pub-btn-wide"
              onClick={handleJoin}
              disabled={isPending || isLeavingGroup}
            >
              <ArrowRight className="size-4" aria-hidden="true" />
              {isPending ? "Joining…" : "Join group"}
            </Button>
          )}

          {isCurrentUserError && invitePreview && isRoomPlayMode(invitePreview.playMode) ? (
            <Link href="/join" className="pub-btn pub-btn-secondary pub-btn-wide">
              Play without an account
            </Link>
          ) : null}

          <Link href="/playlists" className="pub-btn pub-btn-quiet">
            Not now
          </Link>
        </div>
      </main>
      <RejoinDialog seat={seat} onRejoin={(groupId) => router.push(`/groups/${groupId}`)} onDismiss={currentUser?.provider === GUEST_AUTH_PROVIDER ? undefined : dismissSeat} />
    </div>
  );
}
