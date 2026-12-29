"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, Check, ChevronRight, ListMusic, Search, X } from "lucide-react";
import { Dialog } from "radix-ui";

import { BackClosesPopUp } from "@/components/back-closes-pop-up";
import { PlaylistCoverMosaic } from "@/components/playlist-cover-mosaic";
import { useUpdateGroupSettings } from "@/hooks/generated/group-management/group-management";
import { useGetPlaylist } from "@/hooks/generated/playlist-management/playlist-management";
import { useGetUserPlaylists } from "@/hooks/generated/user-management/user-management";
import type { GroupDetailDTO } from "@/hooks/models/groupDetailDTO";
import { useSongChoiceCheck, type GroupSongCheck } from "@/hooks/use-group-song-check";
import { useElementFocusedBeforeOpening, useReturnFocus } from "@/hooks/use-return-focus";
import { useSlideDownToClose } from "@/hooks/use-slide-down-to-close";
import { pluralize } from "@/lib/pluralize";
import { isForbiddenOrNotFoundError } from "@/lib/query-error";
import {
  DIFFICULTIES,
  isEmptyChoice,
  savedSongChoice,
  searchPlaylists,
  songChoiceLabel,
  togglePlaylist,
  type PlaylistOption,
  type SongChoice,
} from "@/lib/song-choice";

import "./lobby-song-picker.css";

export const LOBBY_PLAYLIST_BUTTON_ID = "lobby-playlist-button";

const LEVEL_BAR_COUNT = 3;
const STACKED_COVER_COUNT = 2;
const PLAYLIST_GONE_MESSAGE = "One of these playlists is gone. Choose again.";
const SAVE_FAILED_MESSAGE = "Could not save your choice. Try again.";

type PickerView = "songs" | "playlists";

interface LobbySongPickerProps {
  isOpen: boolean;
  groupId: number;
  group: GroupDetailDTO;
  /** Set when the admin comes from a playlist, which then opens already chosen. */
  preselectedPlaylistId: number | null;
  onSaved: (group: GroupDetailDTO) => void;
  onClose: () => void;
}

export function LobbySongPicker({ isOpen, onClose, onSaved, ...contentProps }: LobbySongPickerProps) {
  const openerElement = useElementFocusedBeforeOpening(isOpen);
  const isSavedReference = useRef(false);
  const slideReference = useSlideDownToClose(isOpen, onClose);
  const returnFocus = useReturnFocus({
    openerElement,
    onCloseAutoFocus: (event) => {
      // Saving can remove the warning that opened the pop-up, and this button shows the new choice.
      const playlistButton = document.getElementById(LOBBY_PLAYLIST_BUTTON_ID);
      if (!playlistButton || (!isSavedReference.current && openerElement?.isConnected && openerElement !== document.body)) return;
      event.preventDefault();
      playlistButton.focus();
    },
  });

  function handleSaved(group: GroupDetailDTO) {
    isSavedReference.current = true;
    onSaved(group);
  }

  useEffect(() => {
    if (isOpen) isSavedReference.current = false;
  }, [isOpen]);

  return (
    <Dialog.Root open={isOpen} onOpenChange={(isNextOpen) => { if (!isNextOpen) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="song-picker-scrim" />
        <Dialog.Content ref={slideReference} className="song-picker" aria-describedby={undefined} {...returnFocus}>
          <BackClosesPopUp />
          <SongPickerContent {...contentProps} onSaved={handleSaved} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function toPlaylistOption(playlist: { id: number; name: string; songCount: number; previewYoutubeIds?: string[] }): PlaylistOption {
  return {
    id: playlist.id,
    name: playlist.name,
    songCount: playlist.songCount,
    previewYoutubeIds: playlist.previewYoutubeIds ?? [],
  };
}

function SongPickerContent({ groupId, group, preselectedPlaylistId, onSaved }: Omit<LobbySongPickerProps, "isOpen" | "onClose">) {
  const [view, setView] = useState<PickerView>(preselectedPlaylistId === null ? "songs" : "playlists");
  const [hasVisitedPlaylists, setHasVisitedPlaylists] = useState(false);
  const [choice, setChoice] = useState<SongChoice>(() => preselectedPlaylistId === null
    ? savedSongChoice(group)
    : { ...savedSongChoice(group), difficultyTier: null, playlistIds: [preselectedPlaylistId] });
  // Rows keep their place while they are ticked. Chosen ones move to the top when the list opens again.
  const [idsOnTop, setIdsOnTop] = useState(choice.playlistIds);
  const [saveError, setSaveError] = useState("");
  const [isPlaylistGone, setIsPlaylistGone] = useState(false);
  const [isSavedChoiceStale, setIsSavedChoiceStale] = useState(false);
  const updateSettings = useUpdateGroupSettings();
  const playlistsQuery = useGetUserPlaylists({ query: { refetchOnMount: "always" } });
  const { songCheck, error: songCheckError } = useSongChoiceCheck(groupId, group, choice);

  const listedPlaylists = useMemo(
    () => mergePlaylists(playlistsQuery.data ?? [], isSavedChoiceStale ? [] : group.playlists ?? []),
    [group.playlists, isSavedChoiceStale, playlistsQuery.data],
  );
  const unlistedPlaylistId = choice.playlistIds.find((chosenId) => !listedPlaylists.some((playlist) => playlist.id === chosenId));
  const unlistedPlaylistQuery = useGetPlaylist(unlistedPlaylistId ?? 0, { includeSongs: false }, {
    query: { enabled: unlistedPlaylistId !== undefined && !playlistsQuery.isLoading, retry: false },
  });
  const unlistedPlaylist = unlistedPlaylistId === undefined ? undefined : unlistedPlaylistQuery.data;
  const playlists = useMemo(
    () => unlistedPlaylist ? mergePlaylists(listedPlaylists, [unlistedPlaylist]) : listedPlaylists,
    [listedPlaylists, unlistedPlaylist],
  );

  const { refetch: refetchPlaylists } = playlistsQuery;
  const latestReference = useRef({ refetchPlaylists });
  useEffect(() => { latestReference.current = { refetchPlaylists }; });

  // The server knows first that a playlist was deleted or is no longer shared.
  async function dropMissingPlaylists() {
    const { data: currentPlaylists } = await latestReference.current.refetchPlaylists();
    if (!currentPlaylists) return;
    const currentIds = new Set(currentPlaylists.map((playlist) => playlist.id));
    setIsPlaylistGone(true);
    setIsSavedChoiceStale(true);
    setChoice((currentChoice) => ({
      ...currentChoice,
      playlistIds: currentChoice.playlistIds.filter((playlistId) => currentIds.has(playlistId)),
    }));
  }

  const isChoiceRefused = isForbiddenOrNotFoundError(songCheckError);
  useEffect(() => {
    if (isChoiceRefused) void dropMissingPlaylists();
  }, [isChoiceRefused]);

  function changeChoice(nextChoice: SongChoice) {
    setSaveError("");
    setIsPlaylistGone(false);
    setChoice(nextChoice);
  }

  function openPlaylists() {
    setIdsOnTop(choice.playlistIds);
    setHasVisitedPlaylists(true);
    setView("playlists");
  }

  function save() {
    setSaveError("");
    updateSettings.mutate(
      { groupId, data: choice.difficultyTier ? { difficultyTier: choice.difficultyTier } : { playlistIds: choice.playlistIds, confirmedYearsOnly: choice.confirmedYearsOnly } },
      {
        onSuccess: onSaved,
        onError: (error) => {
          if (isForbiddenOrNotFoundError(error) && choice.playlistIds.length > 0) {
            void dropMissingPlaylists();
            return;
          }
          setSaveError(SAVE_FAILED_MESSAGE);
        },
      },
    );
  }

  const footer = (
    <PickerFooter
      choice={choice}
      songCheck={songCheck}
      isSaving={updateSettings.isPending}
      error={isPlaylistGone ? PLAYLIST_GONE_MESSAGE : saveError}
      onSave={save}
      isPlaylistView={view === "playlists"}
      onClear={() => changeChoice({ ...choice, difficultyTier: null, playlistIds: [] })}
      onChooseConfirmedYearsOnly={(confirmedYearsOnly) => changeChoice({ ...choice, confirmedYearsOnly })}
    />
  );

  if (view === "playlists") {
    return (
      <PlaylistsView
        playlists={playlists}
        idsOnTop={idsOnTop}
        chosenIds={choice.playlistIds}
        isLoading={playlistsQuery.isLoading}
        isLoadFailed={playlistsQuery.isError && playlistsQuery.data === undefined}
        onRetry={() => void refetchPlaylists()}
        onToggle={(playlistId) => changeChoice(togglePlaylist(choice, playlistId))}
        onBack={() => { setHasVisitedPlaylists(true); setView("songs"); }}
      >
        {footer}
      </PlaylistsView>
    );
  }
  return (
    <SongsView
      choice={choice}
      chosenPlaylists={playlists.filter((playlist) => choice.playlistIds.includes(playlist.id))}
      isBackFromPlaylists={hasVisitedPlaylists}
      onChooseDifficulty={(difficultyTier) => changeChoice({ ...choice, difficultyTier, playlistIds: [] })}
      onOpenPlaylists={openPlaylists}
    >
      {footer}
    </SongsView>
  );
}

function mergePlaylists(
  playlists: Parameters<typeof toPlaylistOption>[0][],
  additionalPlaylists: Parameters<typeof toPlaylistOption>[0][],
): PlaylistOption[] {
  const optionsById = new Map([...additionalPlaylists, ...playlists].map((playlist) => [playlist.id, toPlaylistOption(playlist)]));
  return [...optionsById.values()].sort((firstPlaylist, secondPlaylist) => firstPlaylist.name.localeCompare(secondPlaylist.name));
}

function CloseButton() {
  return (
    <Dialog.Close className="song-picker-icon-button" aria-label="Close">
      <X className="size-6" aria-hidden="true" />
    </Dialog.Close>
  );
}

interface PickerFooterProps {
  choice: SongChoice;
  songCheck: GroupSongCheck | undefined;
  isSaving: boolean;
  error: string;
  isPlaylistView: boolean;
  onSave: () => void;
  onClear: () => void;
  onChooseConfirmedYearsOnly: (confirmedYearsOnly: boolean) => void;
}

interface UnconfirmedYearsQuestionProps {
  songCheck: GroupSongCheck;
  confirmedYearsOnly: boolean;
  onChoose: (confirmedYearsOnly: boolean) => void;
}

/** Shows only for playlists that hold a song whose year nobody confirmed. */
function UnconfirmedYearsQuestion({ songCheck, confirmedYearsOnly, onChoose }: UnconfirmedYearsQuestionProps) {
  const { allSongCount, confirmedSongCount } = songCheck;
  const unconfirmedSongCount = allSongCount - confirmedSongCount;
  const answers = [
    { isConfirmedOnly: false, name: "Play all songs", songCount: allSongCount },
    { isConfirmedOnly: true, name: "Leave them out", songCount: confirmedSongCount },
  ];
  return (
    <fieldset className="song-picker-years">
      <legend>{unconfirmedSongCount === 1 ? "1 song has a year that may be wrong" : `${unconfirmedSongCount} songs have a year that may be wrong`}</legend>
      <div>
        {answers.map(({ isConfirmedOnly, name, songCount }) => (
          <label key={name} className="song-picker-year">
            <input
              type="radio"
              name="unconfirmed-years"
              className="song-picker-input"
              checked={confirmedYearsOnly === isConfirmedOnly}
              onChange={() => onChoose(isConfirmedOnly)}
            />
            <strong>{name}</strong>
            <small>{pluralize(songCount, "song")}</small>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function PickerFooter({ choice, songCheck, isSaving, error, isPlaylistView, onSave, onClear, onChooseConfirmedYearsOnly }: PickerFooterProps) {
  const shownChoice = isPlaylistView ? { ...choice, difficultyTier: null } : choice;
  const isShort = !isEmptyChoice(shownChoice) && songCheck?.enoughSongs === false;
  const missingSongCount = songCheck ? songCheck.requiredSongCount - songCheck.availableSongCount : 0;
  const hasUnconfirmedYears = shownChoice.difficultyTier === null && shownChoice.playlistIds.length > 0
    && songCheck !== undefined && songCheck.confirmedSongCount < songCheck.allSongCount;
  const isShortOnlyWithoutThem = choice.confirmedYearsOnly && songCheck !== undefined && songCheck.allSongCount >= songCheck.requiredSongCount;
  let shortageMessage = `Not enough songs yet. Add ${missingSongCount} more.`;
  if (choice.difficultyTier) shortageMessage = "Not enough songs for this yet. Use your playlists.";
  else if (isShortOnlyWithoutThem) shortageMessage = `Too few songs are left. Play all songs, or add ${missingSongCount} more.`;
  return (
    <footer className="song-picker-footer">
      {hasUnconfirmedYears ? <UnconfirmedYearsQuestion songCheck={songCheck} confirmedYearsOnly={choice.confirmedYearsOnly} onChoose={onChooseConfirmedYearsOnly} /> : null}
      {error ? <p role="alert" className="song-picker-message is-error">{error}</p> : null}
      <div role="status">
        {isShort && !error ? <p className="song-picker-message">{shortageMessage}</p> : null}
      </div>
      <div className="song-picker-actions">
        {isPlaylistView ? (
          <>
            <span className="song-picker-count">{choice.playlistIds.length} chosen</span>
            <button type="button" className="song-picker-clear" onClick={onClear} disabled={choice.playlistIds.length === 0}>Clear</button>
          </>
        ) : null}
        <button type="button" className="song-picker-save" onClick={onSave} disabled={isSaving || isShort || isEmptyChoice(shownChoice)}>
          {isSaving ? "Saving..." : songChoiceLabel(shownChoice, songCheck?.availableSongCount)}
        </button>
      </div>
    </footer>
  );
}

interface SongsViewProps {
  choice: SongChoice;
  chosenPlaylists: PlaylistOption[];
  isBackFromPlaylists: boolean;
  onChooseDifficulty: (difficultyTier: NonNullable<SongChoice["difficultyTier"]>) => void;
  onOpenPlaylists: () => void;
  children: ReactNode;
}

function SongsView({ choice, chosenPlaylists, isBackFromPlaylists, onChooseDifficulty, onOpenPlaylists, children }: SongsViewProps) {
  const difficultiesReference = useRef<HTMLFieldSetElement>(null);
  const playlistsButtonReference = useRef<HTMLButtonElement>(null);
  const hasPlaylists = choice.playlistIds.length > 0;
  const focusesPlaylists = isBackFromPlaylists || hasPlaylists;
  const focusesPlaylistsReference = useRef(focusesPlaylists);

  useEffect(() => {
    if (focusesPlaylistsReference.current) {
      playlistsButtonReference.current?.focus();
      return;
    }
    // Without a choice the dialog itself takes focus, so no difficulty looks chosen.
    const chosenDifficulty = difficultiesReference.current?.querySelector<HTMLInputElement>("input:checked");
    (chosenDifficulty ?? difficultiesReference.current?.closest<HTMLElement>("[role='dialog']"))?.focus();
  }, []);

  return (
    <div className="song-picker-view">
      <header className="song-picker-header">
        <Dialog.Title className="song-picker-title">Choose songs</Dialog.Title>
        <CloseButton />
      </header>
      <div className="song-picker-body">
        <fieldset ref={difficultiesReference} className="song-picker-levels">
          <legend className="sr-only">Difficulty</legend>
          {DIFFICULTIES.map(({ tier, name, description }, difficultyIndex) => (
            <label key={tier} className="song-picker-level" data-level={tier}>
              <input
                type="radio"
                name="song-difficulty"
                className="song-picker-input"
                checked={choice.difficultyTier === tier}
                onChange={() => onChooseDifficulty(tier)}
              />
              <span aria-hidden="true" className="song-picker-bars">
                {Array.from({ length: LEVEL_BAR_COUNT }, (_, barIndex) => <i key={barIndex} data-filled={barIndex <= difficultyIndex || undefined} />)}
              </span>
              <strong>{name}</strong>
              <small>{description}</small>
            </label>
          ))}
        </fieldset>
        <p className="song-picker-or">or</p>
        <button
          ref={playlistsButtonReference}
          type="button"
          className="song-picker-playlists"
          data-chosen={hasPlaylists || undefined}
          onClick={onOpenPlaylists}
        >
          {chosenPlaylists.length > 0 ? (
            <span aria-hidden="true" className="song-picker-stack">
              {chosenPlaylists.slice(0, STACKED_COVER_COUNT).map((playlist) => (
                <PlaylistCoverMosaic key={playlist.id} previewYoutubeIds={playlist.previewYoutubeIds} className="song-picker-cover" />
              ))}
            </span>
          ) : (
            <span aria-hidden="true" className="song-picker-playlists-icon"><ListMusic className="size-[26px]" /></span>
          )}
          <span className="song-picker-text">
            <strong>Playlists</strong>
            <small>{hasPlaylists
              ? chosenPlaylists.map((playlist) => playlist.name).join(", ") || pluralize(choice.playlistIds.length, "playlist")
              : "Use your own songs"}</small>
          </span>
          <ChevronRight className="size-5 shrink-0" aria-hidden="true" />
        </button>
      </div>
      {children}
    </div>
  );
}

interface PlaylistsViewProps {
  playlists: PlaylistOption[];
  idsOnTop: number[];
  chosenIds: number[];
  isLoading: boolean;
  isLoadFailed: boolean;
  onRetry: () => void;
  onToggle: (playlistId: number) => void;
  onBack: () => void;
  children: ReactNode;
}

function PlaylistsView({ playlists, idsOnTop, chosenIds, isLoading, isLoadFailed, onRetry, onToggle, onBack, children }: PlaylistsViewProps) {
  const [searchText, setSearchText] = useState("");
  const backButtonReference = useRef<HTMLButtonElement>(null);
  useEffect(() => backButtonReference.current?.focus(), []);

  const isSearching = searchText.trim() !== "";
  const playlistsOnTop = playlists.filter((playlist) => idsOnTop.includes(playlist.id));
  const otherPlaylists = playlists.filter((playlist) => !idsOnTop.includes(playlist.id));
  const foundPlaylists = searchPlaylists([...playlistsOnTop, ...otherPlaylists], searchText);

  function renderRows(rows: PlaylistOption[], label: string) {
    return (
      <ul aria-label={label} className="song-picker-rows">
        {rows.map((playlist) => (
          <li key={playlist.id}>
            <label className="song-picker-row">
              <input
                type="checkbox"
                className="song-picker-input"
                checked={chosenIds.includes(playlist.id)}
                onChange={() => onToggle(playlist.id)}
              />
              <PlaylistCoverMosaic previewYoutubeIds={playlist.previewYoutubeIds} className="song-picker-cover" />
              <span className="song-picker-text">
                <strong title={playlist.name}>{playlist.name}</strong>
                <small>{pluralize(playlist.songCount, "song")}</small>
              </span>
              <span aria-hidden="true" className="song-picker-check"><Check className="size-[17px]" strokeWidth={3} /></span>
            </label>
          </li>
        ))}
      </ul>
    );
  }

  let list: ReactNode;
  if (isLoading) {
    list = <p role="status" className="song-picker-note">Loading playlists...</p>;
  } else if (isLoadFailed) {
    list = (
      <div className="song-picker-note">
        <p role="alert">Could not load your playlists.</p>
        <button type="button" className="song-picker-secondary" onClick={onRetry}>Try again</button>
      </div>
    );
  } else if (playlists.length === 0) {
    list = (
      <div className="song-picker-note">
        <p>You have no playlists yet.</p>
        <Link href="/playlists" className="song-picker-secondary">Make a playlist</Link>
      </div>
    );
  } else if (isSearching) {
    list = foundPlaylists.length > 0
      ? renderRows(foundPlaylists, "Search results")
      : <p className="song-picker-note">No playlist has this name.</p>;
  } else {
    list = (
      <>
        {playlistsOnTop.length > 0 ? <><h3>Chosen</h3>{renderRows(playlistsOnTop, "Chosen")}</> : null}
        {otherPlaylists.length > 0 ? <><h3>All playlists</h3>{renderRows(otherPlaylists, "All playlists")}</> : null}
      </>
    );
  }

  return (
    <div className="song-picker-view is-list">
      <header className="song-picker-header">
        <div className="song-picker-back">
          <button ref={backButtonReference} type="button" className="song-picker-icon-button" aria-label="Back" onClick={onBack}>
            <ArrowLeft className="size-6" aria-hidden="true" />
          </button>
          <Dialog.Title className="song-picker-title">Playlists</Dialog.Title>
        </div>
        <CloseButton />
      </header>
      <label className="song-picker-search">
        <Search className="size-5 shrink-0" aria-hidden="true" />
        <input
          type="search"
          aria-label="Search playlists"
          placeholder="Search"
          autoComplete="off"
          enterKeyHint="search"
          value={searchText}
          onChange={(event) => setSearchText(event.target.value)}
        />
      </label>
      <div className="song-picker-body">{list}</div>
      {children}
    </div>
  );
}
