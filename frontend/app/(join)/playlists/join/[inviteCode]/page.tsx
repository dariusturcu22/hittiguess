"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, ListMusic, Pencil } from "lucide-react";

import { Button } from "@/components/shadcn/button";
import { Input } from "@/components/shadcn/input";
import { Label } from "@/components/shadcn/label";
import { PublicHeader } from "@/components/public-header";
import {
  getGetUserPlaylistsQueryKey,
  useGetCurrentUser,
  useJoinPlaylist,
} from "@/hooks/generated/user-management/user-management";
import { useGetInvitePreview } from "@/hooks/generated/playlist-management/playlist-management";
import { playlistTitleColor } from "@/lib/playlist-colors";
import { pluralize } from "@/lib/pluralize";
import { safeAvatarPreviewUrl } from "@/lib/safe-avatar-url";

interface PageProps {
  params: Promise<{ inviteCode: string }>;
}

export default function JoinPlaylistPage({ params }: PageProps) {
  const { inviteCode } = use(params);
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data: currentUser, isLoading: isCurrentUserLoading, isError: isCurrentUserError } = useGetCurrentUser({
    query: { retry: false },
    request: { skipAuthRedirect: true },
  });
  const { data: invitePreview, isError: isInvitePreviewError } = useGetInvitePreview(inviteCode);
  const { mutate: joinPlaylist, isPending } = useJoinPlaylist();

  const [displayNameDraft, setDisplayNameDraft] = useState<string | null>(null);
  const [avatarUrlDraft, setAvatarUrlDraft] = useState<string | null>(null);
  const displayName = displayNameDraft ?? currentUser?.username ?? "";
  const avatarUrl = avatarUrlDraft ?? currentUser?.imageUrl ?? "";
  const previewAvatarUrl = safeAvatarPreviewUrl(avatarUrl);
  const [isEditingIdentity, setIsEditingIdentity] = useState(false);
  const [error, setError] = useState("");

  const handleJoin = () => {
    setError("");
    const trimmedName = displayName.trim();
    const changedFromAccountName =
      trimmedName && trimmedName !== currentUser?.username;
    const changedFromAccountAvatar =
      avatarUrl.trim() && avatarUrl.trim() !== currentUser?.imageUrl;

    joinPlaylist(
      {
        playlistInviteCode: inviteCode,
        data: {
          displayName: changedFromAccountName ? trimmedName : undefined,
          avatarUrl: changedFromAccountAvatar ? avatarUrl.trim() : undefined,
        },
      },
      {
        onSuccess: (playlist) => {
          queryClient.invalidateQueries({
            queryKey: getGetUserPlaylistsQueryKey(),
          });
          router.push(`/playlists/${playlist.id}`);
        },
        onError: () => {
          setError("That invite link isn’t valid.");
        },
      },
    );
  };

  const avatarInitial =
    displayName.trim().charAt(0).toUpperCase() ||
    currentUser?.username?.trim().charAt(0).toUpperCase() ||
    "?";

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
            <ListMusic className="size-10" />
          </div>
          <h1 className="pub-h1 text-[28px] md:text-[36px]">
            This invite link is no longer valid
          </h1>
          <p className="pub-prose text-base text-muted-foreground">
            The playlist may have been deleted or the link revoked. Ask the owner for a fresh one.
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
        style={{ background: "var(--pub-lavender)", opacity: 0.22 }}
      />
      <span
        aria-hidden="true"
        className="pub-blob h-[220px] w-[220px] -top-[110px] -end-[80px] md:h-[440px] md:w-[440px] md:-top-[220px] md:-end-[150px]"
        style={{ background: "var(--pub-lavender)", opacity: 0.9 }}
      />
      <PublicHeader />

      <main className="pub-main-split">
        <div className="flex flex-col items-center gap-4 text-center">
          <div
            className="grid size-[220px] sm:size-[280px] lg:size-[320px] grid-cols-2 overflow-hidden rounded-[32px] border-[5px] border-[var(--pub-card-ink)] shadow-[8px_8px_0_var(--shadow-color)] -rotate-[4deg]"
            aria-hidden="true"
          >
            <span className="flex items-center justify-center" style={{ background: "var(--pub-lavender)" }}>
              <ListMusic className="size-9 text-[var(--pub-card-ink)]/50" />
            </span>
            <span className="flex items-center justify-center" style={{ background: "var(--pub-peach)" }}>
              <ListMusic className="size-9 text-[var(--pub-card-ink)]/50" />
            </span>
            <span className="flex items-center justify-center" style={{ background: "var(--pub-pink)" }}>
              <ListMusic className="size-9 text-[var(--pub-card-ink)]/50" />
            </span>
            <span className="flex items-center justify-center" style={{ background: "var(--pub-green)" }}>
              <ListMusic className="size-9 text-[var(--pub-card-ink)]/50" />
            </span>
          </div>

          <div
            className="font-display text-2xl sm:text-3xl mt-2"
            style={{ color: invitePreview?.color ? playlistTitleColor(invitePreview.color) : "var(--marketing-accent)" }}
          >
            <bdi>{invitePreview?.name ?? "Playlist"}</bdi>
          </div>
          <b className="text-sm text-muted-foreground tabular-nums">
            {pluralize(invitePreview?.songCount ?? 0, "song")}
          </b>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {(invitePreview?.members ?? []).slice(0, 4).map((member) => {
              const memberLabel = member.displayName || member.username || "?";
              return (
                <div key={member.userId} className="flex flex-col items-center gap-1">
                  <span className="avatar-initial flex size-11 items-center justify-center rounded-full border-2 border-border-strong bg-primary font-display text-sm text-primary-foreground">
                    {memberLabel.charAt(0).toUpperCase()}
                  </span>
                  <b className="text-xs text-foreground max-w-[80px] truncate">
                    <bdi>{memberLabel}</bdi>
                  </b>
                </div>
              );
            })}
          </div>
        </div>

        <div className="pub-auth-col">
          <h1 className="pub-h1 text-center text-[32px] md:text-[40px]">
            You&rsquo;re invited
          </h1>

          <div className="w-full space-y-3">
            <div className="flex items-end gap-3.5 w-full">
              <button
                type="button"
                onClick={() => setIsEditingIdentity((previousValue) => !previousValue)}
                aria-label="Change picture"
                title="Customize how you appear in this playlist"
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
                <Label htmlFor="playlist-join-display-name" className="text-xs font-semibold text-muted-foreground ps-4">
                  Join as
                </Label>
                <Input
                  id="playlist-join-display-name"
                  value={displayName}
                  onChange={(event) => setDisplayNameDraft(event.target.value)}
                  className="pub-input"
                />
              </div>
            </div>

            {isEditingIdentity ? (
              <div className="pub-field">
                <Label htmlFor="playlist-join-avatar-url" className="text-xs font-semibold text-muted-foreground ps-4">
                  Avatar URL (optional)
                </Label>
                <Input
                  id="playlist-join-avatar-url"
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
              different name or picture in this playlist.
            </p>
          </div>

          {error ? (
            <p role="alert" className="pub-banner">{error}</p>
          ) : null}

          {isCurrentUserError && !isCurrentUserLoading ? (
            <Link
              href={`/login?returnTo=${encodeURIComponent(`/playlists/join/${inviteCode}`)}`}
              className="pub-btn pub-btn-primary pub-btn-wide"
            >
              <ArrowRight className="size-4" aria-hidden="true" />
              Log in to join
            </Link>
          ) : (
            <Button
              className="pub-btn pub-btn-primary pub-btn-wide"
              onClick={handleJoin}
              disabled={isPending || isCurrentUserLoading}
            >
              <ArrowRight className="size-4" aria-hidden="true" />
              {isPending ? "Joining…" : "Join playlist"}
            </Button>
          )}

          <Link href="/playlists" className="pub-btn pub-btn-quiet">
            Not now
          </Link>
        </div>
      </main>
    </div>
  );
}
