"use client";

import React, { use } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Crown, Eye, Plus, Trash2, UserX, Ban, Copy, Pencil } from "lucide-react";

import {
  useGetPlaylist,
  useGetMembers,
  useUpdatePlaylist,
  useUpdateMemberGrants,
  useKickMember,
  useBanMember,
  usePublishPlaylist,
  useUnpublishPlaylist,
  getGetMembersQueryKey,
  getGetPlaylistQueryKey,
} from "@/hooks/generated/playlist-management/playlist-management";
import type { PlaylistMemberDTO } from "@/hooks/models/playlistMemberDTO";
import { useUploadPlaylistCover } from "@/hooks/generated/pixel-art-images/pixel-art-images";
import { PlaylistCoverMosaic } from "@/components/playlist-cover-mosaic";
import { PixelImageInput } from "@/components/pixel-image-input";
import { DEFAULT_PLAYLIST_COLOR, PLAYLIST_COLOR_PRESETS, playlistTitleColor } from "@/lib/playlist-colors";
import { Skeleton } from "@/components/shadcn/skeleton";

const MAX_DESCRIPTION_LENGTH = 300;
import { getGetUserPlaylistsQueryKey } from "@/hooks/generated/user-management/user-management";
import { useQueryClient } from "@tanstack/react-query";
import { AXIOS_INSTANCE } from "@/lib/axios-instance";
import { copyText } from "@/lib/clipboard";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/shadcn/alert-dialog";

interface PageProps {
  params: Promise<{ playlistId: string }>;
}

type GrantKey = "canRead" | "canWrite" | "canDelete";

// Eight preset cover colours from the mockup, stored as the 6-hex form the
// UpdatePlaylistRequest pattern requires (no leading #).

const GRANT_DEFINITIONS: { key: GrantKey; label: string; icon: React.ReactNode }[] =
  [
    { key: "canRead", label: "Read", icon: <Eye className="size-[13px]" /> },
    { key: "canWrite", label: "Add songs", icon: <Plus className="size-[13px]" /> },
    {
      key: "canDelete",
      label: "Remove songs",
      icon: <Trash2 className="size-[13px]" />,
    },
  ];

function memberInitial(member: PlaylistMemberDTO): string {
  const source = member.displayName || member.username || "?";
  return source.charAt(0).toUpperCase();
}

function joinedLabel(joinedAt?: string): string {
  if (!joinedAt) {
    return "Member";
  }
  return `Joined ${new Intl.DateTimeFormat("en", { month: "short", year: "numeric" }).format(new Date(joinedAt))}`;
}

function MemberRow({
  playlistId,
  member,
}: {
  playlistId: number;
  member: PlaylistMemberDTO;
}) {
  const queryClient = useQueryClient();
  const updateGrants = useUpdateMemberGrants();
  const kickMember = useKickMember();
  const banMember = useBanMember();

  const userId = member.userId;

  function invalidate() {
    queryClient.invalidateQueries({
      queryKey: getGetMembersQueryKey(playlistId),
    });
  }

  function toggleGrant(key: GrantKey) {
    if (userId == null) {
      return;
    }
    updateGrants.mutate(
      {
        playlistId,
        userId,
        data: {
          canRead: member.canRead,
          canWrite: member.canWrite,
          canDelete: member.canDelete,
          [key]: !member[key],
        },
      },
      {
        onSuccess: () => {
          invalidate();
          toast.success("Member access updated");
        },
        onError: () => toast.error("Couldn't update that member's access. Try again."),
      },
    );
  }

  if (member.owner) {
    return (
      <div className="flex items-center gap-3 px-5 py-[11px] border-b-2 border-background last:border-b-0">
        <span className="w-9 h-9 rounded-full flex items-center justify-center font-display text-[13px] text-primary-foreground bg-primary shrink-0">
          {memberInitial(member)}
        </span>
        <span className="flex-1 min-w-0">
          <span className="flex items-center gap-1.5 font-semibold text-[13px] text-card-foreground min-w-0">
            <span className="truncate">{member.displayName || member.username}</span>
            <Crown className="size-[13px] text-warning shrink-0" />
          </span>
          <span className="block text-[10.5px] text-muted-foreground mt-0.5">
            Playlist admin
          </span>
        </span>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-[11px] border-b-2 border-background last:border-b-0 sm:px-5">
      <span className="w-9 h-9 rounded-full flex items-center justify-center font-display text-[13px] text-accent-foreground bg-accent shrink-0">
        {memberInitial(member)}
      </span>
      <span className="flex-1 min-w-0">
        <span className="block font-semibold text-[13px] text-card-foreground truncate">
          {member.displayName || member.username}
        </span>
        <span className="block text-[10.5px] text-muted-foreground mt-0.5">
            {joinedLabel(member.joinedAt)}
        </span>
      </span>

      <span className="flex shrink-0 gap-1.5">
        {GRANT_DEFINITIONS.map((grant) => {
          const on = Boolean(member[grant.key]);
          return (
            <button
              type="button"
              key={grant.key}
              title={grant.label}
              onClick={() => toggleGrant(grant.key)}
              disabled={updateGrants.isPending}
              className={`w-[26px] h-[26px] rounded-lg flex items-center justify-center cursor-pointer border-2 disabled:opacity-60 ${
                on
                  ? "bg-primary/20 text-primary border-primary"
                  : "bg-background text-muted-foreground border-secondary"
              }`}
            >
              {grant.icon}
            </button>
          );
        })}
      </span>

      <span className="flex shrink-0 gap-1.5 sm:ml-1">
        <button
          type="button"
          title="Kick, can rejoin"
          onClick={() =>
            userId != null &&
            kickMember.mutate(
              { playlistId, userId },
              {
                onSuccess: () => {
                  invalidate();
                  toast.success("Member kicked");
                },
                onError: () => toast.error("Couldn't kick that member. Try again."),
              },
            )
          }
          disabled={kickMember.isPending}
          className="w-[30px] h-[30px] rounded-lg flex items-center justify-center cursor-pointer bg-background text-muted-foreground border-2 border-secondary disabled:opacity-60"
        >
          <UserX className="size-[14px]" />
        </button>
        <button
          type="button"
          title="Ban, can't rejoin"
          onClick={() =>
            userId != null &&
            banMember.mutate(
              { playlistId, userId },
              {
                onSuccess: () => {
                  invalidate();
                  toast.success("Member banned");
                },
                onError: () => toast.error("Couldn't ban that member. Try again."),
              },
            )
          }
          disabled={banMember.isPending}
          className="w-[30px] h-[30px] rounded-lg flex items-center justify-center cursor-pointer bg-background text-destructive border-2 border-secondary disabled:opacity-60"
        >
          <Ban className="size-[14px]" />
        </button>
      </span>
    </div>
  );
}

export default function EditPlaylistPage({ params }: PageProps) {
  const { playlistId: rawId } = use(params);
  const playlistId = parseInt(rawId);
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data: playlist, isLoading: isPlaylistLoading } = useGetPlaylist(playlistId, { includeSongs: false });
  const { data: members } = useGetMembers(playlistId);
  const updatePlaylist = useUpdatePlaylist();
  const publishMutation = usePublishPlaylist();
  const unpublishMutation = useUnpublishPlaylist();
  const uploadCover = useUploadPlaylistCover();
  const [isDeleting, setIsDeleting] = React.useState(false);
  const [deleteError, setDeleteError] = React.useState("");
  const [coverError, setCoverError] = React.useState("");
  const [coverVersion, setCoverVersion] = React.useState(0);

  const [nameDraftOverride, setNameDraftOverride] = React.useState<string | null>(null);
  const [descriptionDraftOverride, setDescriptionDraftOverride] = React.useState<string | null>(null);
  const nameDraft = nameDraftOverride ?? playlist?.name ?? "";
  const descriptionDraft = descriptionDraftOverride ?? playlist?.description ?? "";
  const [saveError, setSaveError] = React.useState("");

  const currentColor = playlist?.color ?? DEFAULT_PLAYLIST_COLOR;

  function invalidatePlaylist() {
    queryClient.invalidateQueries({
      queryKey: getGetPlaylistQueryKey(playlistId),
    });
    queryClient.invalidateQueries({
      queryKey: getGetUserPlaylistsQueryKey(),
    });
  }

  function saveName() {
    const trimmed = nameDraft.trim();
    if (trimmed.length === 0) {
      return;
    }
    const trimmedDescription = descriptionDraft.trim();
    const currentDescription = playlist?.description ?? "";
    if (trimmed === playlist?.name && trimmedDescription === currentDescription) {
      router.push(`/playlists/${playlistId}`);
      return;
    }
    setSaveError("");
    updatePlaylist.mutate(
      { playlistId, data: { name: trimmed, description: trimmedDescription } },
      {
        onSuccess: () => {
          invalidatePlaylist();
          toast.success("Changes saved");
          router.push(`/playlists/${playlistId}`);
        },
        onError: () => {
          setSaveError("Couldn't save the changes. Try again.");
        },
      },
    );
  }

  function cancelEdits() {
    setNameDraftOverride(null);
    setDescriptionDraftOverride(null);
    router.push(`/playlists/${playlistId}`);
  }

  async function deletePlaylist() {
    setDeleteError("");
    setIsDeleting(true);
    try {
      await AXIOS_INSTANCE.delete(`/api/playlists/${playlistId}`);
      queryClient.invalidateQueries({ queryKey: getGetUserPlaylistsQueryKey() });
      router.push("/playlists");
    } catch {
      setDeleteError("Couldn't delete this playlist. Check your connection and try again.");
    } finally {
      setIsDeleting(false);
    }
  }

  function selectColor(color: string) {
    if (color === currentColor) {
      return;
    }
    updatePlaylist.mutate(
      { playlistId, data: { color } },
      {
        onSuccess: () => {
          invalidatePlaylist();
          toast.success("Title color updated");
        },
        onError: () => toast.error("Couldn't update the title color. Try again."),
      },
    );
  }

  function uploadCoverImage(pixelBlob: Blob) {
    setCoverError("");
    uploadCover.mutate(
      { playlistId, data: { cover: pixelBlob } },
      {
        onSuccess: () => {
          setCoverVersion((currentVersion) => currentVersion + 1);
          invalidatePlaylist();
          toast.success("Cover updated");
        },
        onError: () => setCoverError("Could not save that cover. Try another image."),
      },
    );
  }

  const customCoverUrl = `${process.env.NEXT_PUBLIC_API_URL}/api/playlists/${playlistId}/cover?version=${coverVersion}`;

  const isPublic = Boolean(playlist?.isPublic);
  const publishing = publishMutation.isPending || unpublishMutation.isPending;

  function togglePublish() {
    const wasPublic = isPublic;
    const options = {
      onSuccess: () => {
        invalidatePlaylist();
        toast.success(wasPublic ? "Playlist unpublished" : "Playlist published");
      },
      onError: () => toast.error("Couldn't change the playlist's public status. Try again."),
    };
    if (isPublic) {
      unpublishMutation.mutate({ playlistId }, options);
    } else {
      publishMutation.mutate({ playlistId }, options);
    }
  }

  const memberList = members ?? [];
  const inviteLink = playlist?.inviteCode
    ? `${typeof window === "undefined" ? "" : window.location.origin}/playlists/join/${playlist.inviteCode}`
    : "";

  if (isPlaylistLoading) {
    return (
      <div className="flex-1 min-w-0 flex flex-col px-4 sm:px-8 min-[1150px]:px-12 pt-6 sm:pt-9 pb-8" data-testid="edit-playlist-skeleton">
        <Skeleton className="h-8 w-56 mb-1" />
        <Skeleton className="h-4 w-72 mb-[22px]" />
        <div className="flex flex-col min-[1150px]:flex-row gap-6 flex-1 min-h-0">
          <Skeleton className="min-h-[320px] flex-[1.5] min-w-0 rounded-2xl" />
          <Skeleton className="min-h-[240px] w-full min-[1150px]:w-[460px] shrink-0 rounded-2xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 min-w-0 flex flex-col px-4 sm:px-8 min-[1150px]:px-12 pt-6 sm:pt-9 pb-8 animate-in fade-in-0 duration-200">
      <h1 className="font-display text-[26px] text-accent mb-1 [text-shadow:3px_3px_0_var(--text-shadow-on-page)]">
        Edit playlist
      </h1>
      <p className="text-[12.5px] text-muted-foreground mb-[22px]">
        Only you, as the playlist&apos;s admin, can see this screen.
      </p>

      <div className="flex flex-col min-[1150px]:flex-row gap-6 flex-1 min-h-0">
        <div className="flex-[1.5] min-w-0 bg-card border-[3px] border-border-strong rounded-2xl shadow-lg box-border p-4 sm:p-[26px] min-[1150px]:overflow-y-auto">
          <div className="flex flex-col sm:flex-row gap-4 sm:gap-[22px] mb-6">
            <div className="group relative w-[120px] h-[120px] sm:w-[158px] sm:h-[158px] shrink-0">
              <PlaylistCoverMosaic
                key={coverVersion}
                previewYoutubeIds={playlist?.previewYoutubeIds ?? []}
                customCoverUrl={customCoverUrl}
                className="w-full h-full"
              />
              <PixelImageInput
                label="Change playlist cover"
                disabled={uploadCover.isPending}
                buttonClassName="absolute inset-0 rounded-[17px] bg-background/55 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 disabled:opacity-0 flex items-center justify-center text-card-foreground"
                onPixelized={(pixelBlob) => uploadCoverImage(pixelBlob)}
                onError={setCoverError}
              >
                {uploadCover.isPending ? "Saving..." : <Pencil className="size-6" />}
              </PixelImageInput>
              {coverError ? (
                <p role="alert" className="absolute -bottom-6 left-0 text-[11px] text-destructive whitespace-nowrap">
                  {coverError}
                </p>
              ) : null}
            </div>
            <div className="flex-1 min-w-0 flex flex-col justify-center gap-4">
              <div>
                <label
                  htmlFor="playlist-name"
                  className="block mb-[7px] text-[11px] font-bold uppercase tracking-[0.5px] text-muted-foreground"
                >
                  Name
                </label>
                <input
                  id="playlist-name"
                  type="text"
                  value={nameDraft}
                  onChange={(event) => setNameDraftOverride(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      saveName();
                    }
                  }}
                  className="w-full box-border font-display text-[22px] bg-background border-2 border-accent rounded-md px-4 py-2.5"
                  style={{ color: playlistTitleColor(currentColor) }}
                />
              </div>
              <div>
                <label className="block mb-[9px] text-[11px] font-bold uppercase tracking-[0.5px] text-muted-foreground">
                  Title color
                </label>
                <div className="flex flex-wrap items-center gap-[11px] ml-1.5">
                  {PLAYLIST_COLOR_PRESETS.map((color) => {
                    const selected = color === currentColor;
                    return (
                      <button
                        type="button"
                        key={color}
                        onClick={() => selectColor(color)}
                        aria-label={`Set colour #${color}`}
                        aria-pressed={selected}
                        className="w-6 h-6 rounded-full cursor-pointer shrink-0"
                        style={{
                          background: `#${color}`,
                          boxShadow: selected
                            ? `0 0 0 3px var(--card), 0 0 0 5px #${color}`
                            : undefined,
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <div className="mb-4">
            <label className="block mb-[7px] text-[11px] font-bold uppercase tracking-[0.5px] text-muted-foreground">
              Invite link
            </label>
            <div className="flex items-center gap-2 bg-background border-2 border-secondary rounded-md py-2 pl-4 pr-2">
              <span className="flex-1 min-w-0 text-[12.5px] text-muted-foreground truncate">
                {inviteLink || "..."}
              </span>
              <button
                type="button"
                onClick={async () => {
                  if (!inviteLink) return;
                  const copied = await copyText(inviteLink);
                  if (copied) {
                    toast.success("Invite link copied");
                  } else {
                    toast.error("Couldn't copy the invite link. Try again.");
                  }
                }}
                disabled={!inviteLink}
                className="size-8 rounded-lg bg-secondary text-card-foreground flex items-center justify-center disabled:opacity-50"
                aria-label="Copy invite link"
              >
                <Copy className="size-3.5" />
              </button>
            </div>
            <p className="text-[11px] text-muted-foreground/70 mt-2">
              Fixed for this playlist&apos;s lifetime, it doesn&apos;t change.
            </p>
          </div>

          <div className="flex items-center justify-between mb-[22px]">
            <div>
              <div className="text-[13px] text-card-foreground font-semibold">
                Public playlist
              </div>
              <div className="text-[11px] text-muted-foreground mt-0.5">
                Anyone can find and save this playlist.
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={isPublic}
              onClick={togglePublish}
              disabled={publishing}
              className={`w-10 h-[22px] rounded-full relative shrink-0 cursor-pointer disabled:opacity-60 ${
                isPublic ? "bg-primary" : "bg-secondary"
              }`}
            >
              <span
                className={`w-4 h-4 rounded-full bg-border-strong absolute top-[3px] transition-[left] ${
                  isPublic ? "left-[21px]" : "left-[3px]"
                }`}
              />
            </button>
          </div>

          <div className="mb-4">
            <label htmlFor="playlist-description" className="block mb-[7px] text-[11px] font-bold uppercase tracking-[0.5px] text-muted-foreground">
              Description
            </label>
            <textarea
              id="playlist-description"
              rows={3}
              maxLength={MAX_DESCRIPTION_LENGTH}
              value={descriptionDraft}
              onChange={(event) => setDescriptionDraftOverride(event.target.value)}
              placeholder="Tell people what this playlist sounds like."
              className="w-full resize-none box-border bg-background border-2 border-secondary rounded-md px-4 py-3 text-[13px] leading-relaxed text-card-foreground"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 mb-5">
            <button
              type="button"
              onClick={cancelEdits}
              className="px-5 py-3 rounded-full border-2 border-secondary text-[12px] font-semibold text-muted-foreground order-2"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={saveName}
              disabled={updatePlaylist.isPending || nameDraft.trim().length === 0}
              className="px-6 py-3 rounded-full bg-primary text-primary-foreground font-display text-[12px] disabled:opacity-60 order-1"
            >
              {updatePlaylist.isPending ? "Saving..." : "Save changes"}
            </button>
            {saveError ? (
              <p role="alert" className="col-span-2 text-sm text-destructive text-center">{saveError}</p>
            ) : null}
          </div>

          <div className="h-0.5 bg-secondary mb-5" />

          <div className="bg-destructive/[0.08] border-2 border-destructive rounded-2xl box-border px-[18px] py-[15px] flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[13px] text-destructive font-semibold">
                Delete this playlist
              </div>
              <div className="text-[11px] text-muted-foreground mt-[3px]">
                Can&apos;t be undone. All songs and history are lost.
              </div>
            </div>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <button
                  type="button"
                  className="font-sans font-semibold text-[12px] text-destructive bg-transparent px-4 py-[9px] rounded-full border-2 border-destructive box-border cursor-pointer whitespace-nowrap shrink-0 transition-colors hover:bg-destructive hover:text-destructive-foreground"
                >
                  Delete
                </button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete this playlist?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Deletes this playlist permanently. Can&apos;t be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                {deleteError ? <p role="alert" className="text-sm text-destructive">{deleteError}</p> : null}
                <AlertDialogFooter>
                  <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    variant="destructive"
                    disabled={isDeleting}
                    onClick={(event) => {
                      event.preventDefault();
                      deletePlaylist();
                    }}
                  >
                    {isDeleting ? "Deleting..." : "Delete playlist"}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </div>

        <div className="w-full min-[1150px]:w-[460px] shrink-0 bg-card border-[3px] border-border-strong rounded-2xl shadow-lg flex flex-col overflow-hidden">
          <div className="px-[22px] pt-[18px] pb-[14px] border-b-2 border-background shrink-0">
            <div className="font-display text-[15px] text-card-foreground">
              Members ({memberList.length})
            </div>
            <div className="text-[11px] text-muted-foreground mt-[5px] leading-[1.5]">
              Read, add songs, and remove songs are granted separately. Kicking
              lets someone rejoin later; banning doesn&apos;t.
            </div>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto">
            {memberList.length === 0 ? (
              <div className="p-6 text-center text-[13px] text-muted-foreground">
                No members yet.
              </div>
            ) : (
              memberList.map((member) => (
                <MemberRow
                  key={member.userId}
                  playlistId={playlistId}
                  member={member}
                />
              ))
            )}
          </div>
        </div>
      </div>

      <div className="mt-5 shrink-0">
        <Link
          href={`/playlists/${playlistId}`}
          className="text-[12px] text-muted-foreground cursor-pointer hover:text-card-foreground"
        >
          ‹ Back to playlist
        </Link>
      </div>
    </div>
  );
}
