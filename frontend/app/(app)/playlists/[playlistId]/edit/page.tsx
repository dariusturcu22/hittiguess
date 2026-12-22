"use client";

import React, { use } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Check, ChevronLeft, Globe, Link2, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { ModalSurface } from "@/components/modal-surface";
import { PixelImageInput } from "@/components/pixel-image-input";
import { PlaylistCoverMosaic } from "@/components/playlist-cover-mosaic";
import { PlaylistMembers } from "@/components/playlist-members";
import { Skeleton } from "@/components/shadcn/skeleton";
import { useUploadPlaylistCover } from "@/hooks/generated/pixel-art-images/pixel-art-images";
import {
  getGetPlaylistQueryKey,
  useGetMembers,
  useGetPlaylist,
  usePublishPlaylist,
  useUnpublishPlaylist,
  useUpdatePlaylist,
} from "@/hooks/generated/playlist-management/playlist-management";
import { getGetUserPlaylistsQueryKey } from "@/hooks/generated/user-management/user-management";
import { useIsMobile } from "@/hooks/use-mobile";
import { AXIOS_INSTANCE } from "@/lib/axios-instance";
import { copyText } from "@/lib/clipboard";
import {
  DEFAULT_PLAYLIST_COLOR,
  PLAYLIST_COLOR_NAMES,
  PLAYLIST_COLOR_PRESETS,
  playlistTitleColor,
} from "@/lib/playlist-colors";

const MAX_DESCRIPTION_LENGTH = 300;
const LINK_COPIED_RESET_MILLISECONDS = 2_000;
const TABLET_MIN_WIDTH_QUERY = "(min-width: 768px) and (max-width: 1023px)";

interface PageProps {
  params: Promise<{ playlistId: string }>;
}

function useIsTablet(): boolean {
  const [isTablet, setIsTablet] = React.useState(false);

  React.useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mediaQuery = window.matchMedia(TABLET_MIN_WIDTH_QUERY);
    const updateMatch = () => setIsTablet(mediaQuery.matches);
    updateMatch();
    mediaQuery.addEventListener("change", updateMatch);
    return () => mediaQuery.removeEventListener("change", updateMatch);
  }, []);

  return isTablet;
}

export default function EditPlaylistPage({ params }: PageProps) {
  const { playlistId: rawId } = use(params);
  const playlistId = parseInt(rawId, 10);
  const router = useRouter();
  const queryClient = useQueryClient();
  const isMobile = useIsMobile();
  const isTablet = useIsTablet();

  const { data: playlist, isLoading: isPlaylistLoading, isError: isPlaylistError } = useGetPlaylist(playlistId, {
    includeSongs: false,
  });
  const { data: members } = useGetMembers(playlistId);
  const updatePlaylist = useUpdatePlaylist();
  const publishMutation = usePublishPlaylist();
  const unpublishMutation = useUnpublishPlaylist();
  const uploadCover = useUploadPlaylistCover();

  const [isDeleteOpen, setIsDeleteOpen] = React.useState(false);
  const [isDeleting, setIsDeleting] = React.useState(false);
  const [deleteError, setDeleteError] = React.useState("");
  const [coverError, setCoverError] = React.useState("");
  const [coverVersion, setCoverVersion] = React.useState(0);
  const [linkCopied, setLinkCopied] = React.useState(false);
  const [nameDraftOverride, setNameDraftOverride] = React.useState<string | null>(null);
  const [descriptionDraftOverride, setDescriptionDraftOverride] = React.useState<string | null>(null);
  const [saveError, setSaveError] = React.useState("");
  const copiedTimerReference = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    return () => {
      if (copiedTimerReference.current) {
        clearTimeout(copiedTimerReference.current);
      }
    };
  }, []);

  const nameDraft = nameDraftOverride ?? playlist?.name ?? "";
  const descriptionDraft = descriptionDraftOverride ?? playlist?.description ?? "";
  const currentColor = playlist?.color ?? DEFAULT_PLAYLIST_COLOR;
  const isPublic = Boolean(playlist?.isPublic);
  const isPublishing = publishMutation.isPending || unpublishMutation.isPending;
  const memberList = members ?? [];
  const customCoverUrl = `${process.env.NEXT_PUBLIC_API_URL}/api/playlists/${playlistId}/cover?version=${coverVersion}`;
  const inviteLink = playlist?.inviteCode
    ? `${typeof window === "undefined" ? "" : window.location.origin}/playlists/join/${playlist.inviteCode}`
    : "";

  function invalidatePlaylist() {
    queryClient.invalidateQueries({ queryKey: getGetPlaylistQueryKey(playlistId) });
    queryClient.invalidateQueries({ queryKey: getGetUserPlaylistsQueryKey() });
  }

  function saveChanges() {
    const trimmedName = nameDraft.trim();
    if (trimmedName.length === 0) {
      return;
    }
    const trimmedDescription = descriptionDraft.trim();
    const currentDescription = playlist?.description ?? "";
    if (trimmedName === playlist?.name && trimmedDescription === currentDescription) {
      router.push(`/playlists/${playlistId}`);
      return;
    }
    setSaveError("");
    updatePlaylist.mutate(
      { playlistId, data: { name: trimmedName, description: trimmedDescription } },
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
      setIsDeleteOpen(false);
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

  async function handleCopyInviteLink() {
    if (!inviteLink) {
      return;
    }
    const copied = await copyText(inviteLink);
    if (!copied) {
      toast.error("Couldn't copy the invite link. Try again.");
      return;
    }
    setLinkCopied(true);
    toast.success("Invite link copied");
    if (copiedTimerReference.current) {
      clearTimeout(copiedTimerReference.current);
    }
    copiedTimerReference.current = setTimeout(() => {
      setLinkCopied(false);
    }, LINK_COPIED_RESET_MILLISECONDS);
  }

  const inviteCodePill = playlist?.inviteCode ? (
    <button
      type="button"
      className={`lib-invite-code ${linkCopied ? "is-copied" : ""}`}
      aria-label="Copy invite link"
      onClick={handleCopyInviteLink}
    >
      <span className="lib-invite-code-text">{playlist.inviteCode}</span>
      {linkCopied ? (
        <Check className="size-4" aria-hidden="true" />
      ) : (
        <Link2 className="size-4" aria-hidden="true" />
      )}
      <span className="lib-hint" aria-hidden="true">
        {linkCopied ? "Link copied" : "Copy link"}
      </span>
    </button>
  ) : null;

  if (isPlaylistLoading) {
    return (
      <div className="edit-page" data-testid="edit-playlist-skeleton">
        <Skeleton className="h-6 w-36" />
        <Skeleton className="h-12 w-56" />
        <div className="edit-top">
          <Skeleton className="h-40 w-40 rounded-xl" />
          <div className="edit-fields">
            <Skeleton className="h-14 w-full rounded-full" />
            <Skeleton className="h-10 w-72 rounded-full" />
          </div>
        </div>
        <Skeleton className="h-28 w-full rounded-2xl" />
        <Skeleton className="h-16 w-full rounded-2xl" />
      </div>
    );
  }

  if (isPlaylistError && !playlist) {
    return (
      <main className="edit-page">
        <p role="alert" className="edit-error">Couldn&apos;t load this playlist.</p>
        <Link href={`/playlists/${playlistId}`} className="edit-back-link">Back to playlist</Link>
      </main>
    );
  }

  return (
    <main className="edit-page">
      {isMobile ? (
        <div className="edit-head">
          <Link
            href={`/playlists/${playlistId}`}
            className="edit-back-icon"
            aria-label="Back to playlist"
          >
            <ChevronLeft className="size-5" aria-hidden="true" />
          </Link>
          {memberList.length > 0 ? (
            <PlaylistMembers playlistId={playlistId} members={memberList} isOwnerViewer />
          ) : null}
        </div>
      ) : (
        <Link href={`/playlists/${playlistId}`} className="edit-back-link">
          <ChevronLeft className="size-[18px]" aria-hidden="true" />
          <span>{playlist?.name || "Playlist"}</span>
        </Link>
      )}

      <header className="edit-head">
        <div className="edit-title-group">
          <h1 className="edit-title">Edit playlist</h1>
          {!isMobile && !isTablet ? inviteCodePill : null}
        </div>
        {!isMobile && memberList.length > 0 ? (
          <PlaylistMembers playlistId={playlistId} members={memberList} isOwnerViewer />
        ) : null}
      </header>

      <div className="edit-form">
        <div className="edit-top">
          <div className="edit-cover-block">
            <PixelImageInput
              label="Change playlist cover"
              disabled={uploadCover.isPending}
              buttonClassName="edit-cover-trigger"
              onPixelized={(pixelBlob) => uploadCoverImage(pixelBlob)}
              onError={setCoverError}
            >
              <span className="edit-cover-frame">
                <PlaylistCoverMosaic
                  key={coverVersion}
                  previewYoutubeIds={playlist?.previewYoutubeIds ?? []}
                  customCoverUrl={customCoverUrl}
                  className="h-full w-full"
                />
                {uploadCover.isPending ? (
                  <span className="edit-cover-veil">Saving...</span>
                ) : null}
                {isMobile ? (
                  <span className="edit-cover-chip">
                    <Pencil className="size-4" aria-hidden="true" />
                    Change cover
                  </span>
                ) : null}
              </span>
              {!isMobile ? (
                <span className="edit-cover-label">
                  <Pencil className="size-4" aria-hidden="true" />
                  Change cover
                </span>
              ) : null}
            </PixelImageInput>
            {coverError ? (
              <p role="alert" className="edit-error">
                {coverError}
              </p>
            ) : null}
          </div>

          <div className="edit-fields">
            <div className="edit-field-group">
              <label htmlFor="playlist-name" className="edit-label">
                Name
              </label>
              <input
                id="playlist-name"
                type="text"
                value={nameDraft}
                onChange={(event) => setNameDraftOverride(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    saveChanges();
                  }
                }}
                className="edit-name-input"
                style={{ color: playlistTitleColor(currentColor) }}
              />
            </div>

            <div className="edit-field-group">
              <span id="edit-title-color-label" className="edit-label">
                Title color
              </span>
              <div
                role="group"
                aria-labelledby="edit-title-color-label"
                className="edit-swatch-row"
              >
                {PLAYLIST_COLOR_PRESETS.map((color) => {
                  const isSelected = color === currentColor;
                  return (
                    <button
                      type="button"
                      key={color}
                      onClick={() => selectColor(color)}
                      aria-label={PLAYLIST_COLOR_NAMES[color]}
                      aria-pressed={isSelected}
                      className={`edit-swatch ${isSelected ? "is-selected" : ""}`}
                      style={{ backgroundColor: `#${color}` }}
                    />
                  );
                })}
              </div>
            </div>

            {isTablet && inviteCodePill ? (
              <div className="edit-field-group">
                <span className="edit-label">Invite link</span>
                <div className="edit-invite-slot">{inviteCodePill}</div>
              </div>
            ) : null}
          </div>
        </div>

        <div className="edit-field-group">
          <div className="edit-label-row">
            <label htmlFor="playlist-description" className="edit-label">
              Description
            </label>
            <span className="edit-counter">
              {descriptionDraft.length} / {MAX_DESCRIPTION_LENGTH}
            </span>
          </div>
          <textarea
            id="playlist-description"
            rows={3}
            maxLength={MAX_DESCRIPTION_LENGTH}
            value={descriptionDraft}
            onChange={(event) => setDescriptionDraftOverride(event.target.value)}
            placeholder="Tell people what this playlist sounds like."
            className="edit-textarea"
          />
        </div>

        <div className="edit-public-card">
          <Globe className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div className="edit-public-copy">
            <strong className="edit-public-title">Public playlist</strong>
            <span className="edit-public-hint">Anyone can find and save it</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={isPublic}
            aria-label="Public playlist"
            onClick={togglePublish}
            disabled={isPublishing}
            className="edit-switch"
          />
        </div>

        <div className="edit-actions">
          <button
            type="button"
            onClick={saveChanges}
            disabled={updatePlaylist.isPending || nameDraft.trim().length === 0}
            className="lib-btn lib-btn-primary"
          >
            {updatePlaylist.isPending ? "Saving..." : "Save changes"}
          </button>
          <button type="button" onClick={cancelEdits} className="lib-btn lib-btn-secondary">
            Cancel
          </button>
        </div>

        {saveError ? (
          <p role="alert" className="edit-error">
            {saveError}
          </p>
        ) : null}

        {isMobile && inviteCodePill ? (
          <div className="edit-invite-slot">{inviteCodePill}</div>
        ) : null}

        <div className="edit-danger">
          <button
            type="button"
            onClick={() => {
              setDeleteError("");
              setIsDeleteOpen(true);
            }}
            className={`lib-btn lib-btn-danger ${isMobile ? "w-full" : ""}`}
          >
            <Trash2 className="size-4" aria-hidden="true" />
            Delete playlist
          </button>
        </div>
      </div>

      <ModalSurface
        open={isDeleteOpen}
        onOpenChange={(open) => {
          if (!isDeleting) {
            setIsDeleteOpen(open);
          }
        }}
        title="Delete this playlist?"
        showCloseOnPhone
        footer={
          <>
            <button
              type="button"
              disabled={isDeleting}
              onClick={() => setIsDeleteOpen(false)}
              className="lib-btn lib-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isDeleting}
              onClick={deletePlaylist}
              className="lib-btn lib-btn-danger-solid"
            >
              {isDeleting ? "Deleting..." : "Delete playlist"}
            </button>
          </>
        }
      >
        <p className="text-sm text-muted-foreground">
          Deletes this playlist permanently. Can&apos;t be undone.
        </p>
        {deleteError ? (
          <p role="alert" className="edit-error">
            {deleteError}
          </p>
        ) : null}
      </ModalSurface>
    </main>
  );
}
