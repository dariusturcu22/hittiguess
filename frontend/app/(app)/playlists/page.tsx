"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Link2, Plus, Search } from "lucide-react";
import { toast } from "sonner";

import { ModalSurface } from "@/components/modal-surface";
import { PlaylistCoverMosaic } from "@/components/playlist-cover-mosaic";
import { PhantomTrio } from "@/components/phantom-empty-state";
import { Skeleton } from "@/components/shadcn/skeleton";
import {
  getGetUserPlaylistsQueryKey,
  useCreatePlaylist,
  useGetSavedPlaylists,
  useGetUserPlaylists,
} from "@/hooks/generated/user-management/user-management";
import { useUpdatePlaylist } from "@/hooks/generated/playlist-management/playlist-management";
import type { PlaylistSummaryDTO } from "@/hooks/models";
import { useIsMobile } from "@/hooks/use-mobile";
import { DEFAULT_PLAYLIST_COLOR, PLAYLIST_COLOR_NAMES, PLAYLIST_COLOR_PRESETS, playlistTitleColor } from "@/lib/playlist-colors";
import { pluralize } from "@/lib/pluralize";

const LOADING_SKELETON_CARD_COUNT = 8;
const DEFAULT_CREATE_ERROR = "Couldn't create the playlist. Try again.";

const LIBRARY_TABS = [
  { id: "all", label: "All" },
  { id: "owned", label: "Owned" },
  { id: "joined", label: "Joined" },
  { id: "saved", label: "Saved" },
] as const;

type LibraryTab = (typeof LIBRARY_TABS)[number]["id"];

type PlaylistCardItem = Pick<
  PlaylistSummaryDTO,
  "id" | "name" | "color" | "songCount" | "previewYoutubeIds"
>;

function PlaylistCard({ playlist }: { playlist: PlaylistCardItem }) {
  return (
    <Link href={`/playlists/${playlist.id}`} className="lib-panel lib-playlist-card">
      <PlaylistCoverMosaic
        previewYoutubeIds={playlist.previewYoutubeIds ?? []}
        className="lib-card-mosaic"
      />
      <div className="lib-playlist-meta">
        <div className="lib-card-name" style={{ color: playlistTitleColor(playlist.color) }}>
          {playlist.name}
        </div>
        <div className="lib-card-meta">
          <span className="lib-muted">{pluralize(playlist.songCount ?? 0, "song")}</span>
        </div>
      </div>
    </Link>
  );
}

function extractInviteCode(value: string): string {
  const trimmed = value.trim();
  const joinMarker = "/join/";
  const markerIndex = trimmed.lastIndexOf(joinMarker);
  const codeOrLink = markerIndex >= 0 ? trimmed.slice(markerIndex + joinMarker.length) : trimmed;
  return codeOrLink.split(/[?#]/)[0];
}

interface CreatePlaylistDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (playlistId: number) => void;
}

function CreatePlaylistDialog({ open, onOpenChange, onCreated }: CreatePlaylistDialogProps) {
  const queryClient = useQueryClient();
  const { mutate: createPlaylist, isPending: isCreating } = useCreatePlaylist();
  const { mutate: updatePlaylist, isPending: isUpdating } = useUpdatePlaylist();
  const [name, setName] = React.useState("");
  const [color, setColor] = React.useState<string>(DEFAULT_PLAYLIST_COLOR);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const trimmedName = name.trim();
  const pending = isSubmitting || isCreating || isUpdating;

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen && pending) {
      return;
    }
    if (!nextOpen) {
      setName("");
      setColor(DEFAULT_PLAYLIST_COLOR);
    }
    onOpenChange(nextOpen);
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!trimmedName || pending) {
      return;
    }
    setIsSubmitting(true);
    createPlaylist(undefined, {
      onSuccess: (createdPlaylist) => {
        updatePlaylist(
          { playlistId: createdPlaylist.id, data: { name: trimmedName, color } },
          {
            onSuccess: (updatedPlaylist) => {
              setIsSubmitting(false);
              void queryClient.invalidateQueries({ queryKey: getGetUserPlaylistsQueryKey() });
              handleOpenChange(false);
              onCreated(updatedPlaylist.id ?? createdPlaylist.id);
            },
            onError: () => {
              setIsSubmitting(false);
              void queryClient.invalidateQueries({ queryKey: getGetUserPlaylistsQueryKey() });
              toast.error("Couldn't save the playlist name. Try again.");
            },
          },
        );
      },
      onError: () => {
        setIsSubmitting(false);
        toast.error(DEFAULT_CREATE_ERROR);
      },
    });
  }

  return (
    <ModalSurface
      open={open}
      onOpenChange={handleOpenChange}
      title="New playlist"
      footer={
        <>
          <button type="button" className="lib-btn lib-btn-secondary" onClick={() => handleOpenChange(false)} disabled={pending}>
            Cancel
          </button>
          <button type="submit" form="create-playlist-form" className="lib-btn lib-btn-primary" disabled={!trimmedName || pending}>
            {pending ? "Creating..." : "Create"}
          </button>
        </>
      }
    >
      <form id="create-playlist-form" className="lib-dialog-form" onSubmit={submit}>
        <label className="lib-label">
          Name
          <span className="lib-field">
            <input
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Name"
              autoFocus
            />
          </span>
        </label>
        <div className="lib-label" role="group" aria-label="Color">
          Color
          <div className="lib-swatches">
            {PLAYLIST_COLOR_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                className="lib-swatch"
                style={{ backgroundColor: `#${preset}` }}
                aria-label={`${PLAYLIST_COLOR_NAMES[preset]} color`}
                aria-pressed={color === preset}
                onClick={() => setColor(preset)}
              />
            ))}
          </div>
        </div>
      </form>
    </ModalSurface>
  );
}

interface JoinPlaylistDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onJoin: (inviteCode: string) => void;
}

function JoinPlaylistDialog({ open, onOpenChange, onJoin }: JoinPlaylistDialogProps) {
  const [inviteValue, setInviteValue] = React.useState("");
  const inviteCode = extractInviteCode(inviteValue);

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      setInviteValue("");
    }
    onOpenChange(nextOpen);
  }

  return (
    <ModalSurface
      open={open}
      onOpenChange={handleOpenChange}
      title="Join a playlist"
      footer={
        <>
          <button type="button" className="lib-btn lib-btn-secondary" onClick={() => handleOpenChange(false)}>
            Cancel
          </button>
          <button
            type="button"
            className="lib-btn lib-btn-primary"
            disabled={!inviteCode}
            onClick={() => {
              const code = inviteCode;
              handleOpenChange(false);
              onJoin(code);
            }}
          >
            Join
          </button>
        </>
      }
    >
      <form
        className="lib-dialog-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!inviteCode) {
            return;
          }
          const code = inviteCode;
          handleOpenChange(false);
          onJoin(code);
        }}
      >
        <label className="lib-label">
          Code or link
          <span className="lib-field">
            <input
              type="text"
              value={inviteValue}
              onChange={(event) => setInviteValue(event.target.value)}
              placeholder="Paste it here"
              autoFocus
            />
          </span>
        </label>
      </form>
    </ModalSurface>
  );
}

export default function PlaylistsPage() {
  const userPlaylistsQuery = useGetUserPlaylists();
  const savedPlaylistsQuery = useGetSavedPlaylists();
  const router = useRouter();
  const isMobile = useIsMobile();

  const [searchQuery, setSearchQuery] = React.useState("");
  const [libraryTab, setLibraryTab] = React.useState<LibraryTab>("all");
  const [isCreateOpen, setIsCreateOpen] = React.useState(false);
  const [isJoinOpen, setIsJoinOpen] = React.useState(false);

  const handleJoinPlaylist = (inviteCode: string) => {
    router.push(`/playlists/join/${inviteCode}`);
  };

  const playlists = userPlaylistsQuery.data;
  const isLoading = userPlaylistsQuery.isLoading || savedPlaylistsQuery.isLoading;
  const isError = userPlaylistsQuery.isError || savedPlaylistsQuery.isError;

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const matchesSearch = (name: string) => name.toLowerCase().includes(normalizedSearch);
  const membershipPlaylists: PlaylistSummaryDTO[] = playlists ?? [];
  const savedPlaylists: PlaylistCardItem[] = savedPlaylistsQuery.data ?? [];
  const ownedPlaylists = membershipPlaylists.filter((playlist) => playlist.ownedByCurrentUser);
  const joinedPlaylists = membershipPlaylists.filter((playlist) => !playlist.ownedByCurrentUser);
  const allPlaylists: PlaylistCardItem[] = [...membershipPlaylists];
  for (const savedPlaylist of savedPlaylists) {
    if (!allPlaylists.some((playlist) => playlist.id === savedPlaylist.id)) {
      allPlaylists.push(savedPlaylist);
    }
  }
  const tabPlaylists =
    libraryTab === "saved"
      ? savedPlaylists
      : libraryTab === "all"
        ? allPlaylists
        : libraryTab === "owned"
          ? ownedPlaylists
          : joinedPlaylists;
  const visiblePlaylists = tabPlaylists.filter((playlist) => matchesSearch(playlist.name));
  const hasSearch = normalizedSearch.length > 0;
  const libraryIsEmpty = !isLoading && !isError && !hasSearch && allPlaylists.length === 0;
  const tabCounts: Record<LibraryTab, number> = {
    all: allPlaylists.length,
    owned: ownedPlaylists.length,
    joined: joinedPlaylists.length,
    saved: savedPlaylists.length,
  };

  const emptyTitle = hasSearch
    ? "No matches"
    : libraryTab === "joined"
      ? "Nothing joined yet"
      : libraryTab === "owned"
        ? "No playlists yet"
        : libraryTab === "saved"
          ? "Nothing saved yet"
          : "No playlists yet";

  return (
    <div className={`lib-page ${isMobile ? "lib-page-phone" : ""} ${libraryIsEmpty ? "lib-page-empty" : ""}`}>
      {libraryIsEmpty ? (
        <>
          <header className="lib-head">
            <h1 className="lib-title">Your playlists</h1>
          </header>
          <div className="lib-center">
            <PhantomTrio />
            <h2 className="lib-center-title">No playlists yet</h2>
            <div className={`lib-center-actions ${isMobile ? "lib-center-actions-phone" : ""}`}>
              <button
                type="button"
                className="lib-btn lib-btn-primary lib-btn-large"
                onClick={() => setIsCreateOpen(true)}
              >
                <Plus className="size-4" aria-hidden="true" />
                New playlist
              </button>
              <button
                type="button"
                className="lib-btn lib-btn-secondary lib-btn-large"
                onClick={() => setIsJoinOpen(true)}
              >
                <Link2 className="size-4" aria-hidden="true" />
                Join a playlist
              </button>
              <Link href="/explore" className="lib-btn lib-btn-secondary lib-btn-large">
                Explore
              </Link>
            </div>
          </div>
        </>
      ) : (
        <>
          <header className={`lib-head ${isMobile ? "lib-head-phone" : ""}`}>
            <h1 className="lib-title">Your playlists</h1>
            {!isMobile ? (
              <div className="lib-head-actions">
                <button type="button" className="lib-btn lib-btn-secondary" onClick={() => setIsJoinOpen(true)}>
                  <Link2 className="size-4" aria-hidden="true" />
                  Join a playlist
                </button>
                <button type="button" className="lib-btn lib-btn-primary" onClick={() => setIsCreateOpen(true)}>
                  <Plus className="size-4" aria-hidden="true" />
                  New playlist
                </button>
              </div>
            ) : null}
          </header>

          {isMobile ? (
            <div className="lib-head-actions">
              <button
                type="button"
                className="lib-btn lib-btn-primary lib-btn-grow"
                onClick={() => setIsCreateOpen(true)}
              >
                <Plus className="size-4" aria-hidden="true" />
                New playlist
              </button>
              <button type="button" className="lib-btn lib-btn-secondary" onClick={() => setIsJoinOpen(true)}>
                <Link2 className="size-4" aria-hidden="true" />
                Join a playlist
              </button>
            </div>
          ) : null}

          <div className={`lib-toolbar ${isMobile ? "lib-toolbar-phone" : ""}`}>
            <label className="lib-field lib-search-field">
              <Search className="size-4 shrink-0" aria-hidden="true" />
              <input
                type="search"
                aria-label="Search playlists"
                placeholder="Search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
              />
            </label>
            <div className="lib-tabs" role="tablist" aria-label="Playlist filters">
              {LIBRARY_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={libraryTab === tab.id}
                  className="lib-tab"
                  onClick={() => setLibraryTab(tab.id)}
                >
                  {tab.label}
                  <span className="lib-tab-count">{tabCounts[tab.id]}</span>
                </button>
              ))}
            </div>
          </div>

          {isLoading ? (
            <div className="lib-grid" data-testid="playlists-loading-skeleton">
              {Array.from({ length: LOADING_SKELETON_CARD_COUNT }, (_, index) => (
                <Skeleton key={index} className="aspect-[4/5] rounded-2xl" />
              ))}
            </div>
          ) : isError ? (
            <p className="lib-error" role="alert">
              Couldn&apos;t load your playlists.
            </p>
          ) : visiblePlaylists.length === 0 ? (
            <div className="lib-center">
              <PhantomTrio />
              <h2 className="lib-center-title">{emptyTitle}</h2>
              {libraryTab === "owned" ? (
                <button
                  type="button"
                  className="lib-btn lib-btn-primary lib-btn-large"
                  onClick={() => setIsCreateOpen(true)}
                >
                  <Plus className="size-4" aria-hidden="true" />
                  New playlist
                </button>
              ) : libraryTab === "joined" ? (
                <button
                  type="button"
                  className="lib-btn lib-btn-secondary lib-btn-large"
                  onClick={() => setIsJoinOpen(true)}
                >
                  <Link2 className="size-4" aria-hidden="true" />
                  Join a playlist
                </button>
              ) : null}
            </div>
          ) : (
            <div className="lib-grid">
              {visiblePlaylists.map((playlist) => (
                <PlaylistCard key={playlist.id} playlist={playlist} />
              ))}
            </div>
          )}
        </>
      )}

      <CreatePlaylistDialog
        open={isCreateOpen}
        onOpenChange={setIsCreateOpen}
        onCreated={(playlistId) => router.push(`/playlists/${playlistId}`)}
      />
      <JoinPlaylistDialog open={isJoinOpen} onOpenChange={setIsJoinOpen} onJoin={handleJoinPlaylist} />
    </div>
  );
}
