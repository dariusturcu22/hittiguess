import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { GroupDetailDTO } from "@/hooks/models/groupDetailDTO";
import type { SongChoice } from "@/lib/song-choice";

import { LobbySongPicker } from "./lobby-song-picker";

const PARTY_ID = 21;
const ROMANIAN_ID = 22;
const ROCK_ID = 23;
const HTTP_NOT_FOUND = 404;
const MANY_PLAYLISTS = 60;

const playlist = (id: number, name: string, songCount: number) => ({ id, name, songCount, color: "cba6f7", previewYoutubeIds: [] });
const PLAYLISTS = [playlist(PARTY_ID, "Party 2026", 48), playlist(ROMANIAN_ID, "Română hits", 36), playlist(ROCK_ID, "80s rock", 54)];

const state = vi.hoisted(() => ({
  playlists: { data: undefined as unknown, isLoading: false, isError: false, refetch: vi.fn() },
  unlistedPlaylist: undefined as unknown,
  check: { songCheck: undefined as unknown, error: null as unknown },
  checkedChoices: [] as unknown[],
  save: vi.fn(),
  isSaving: false,
}));

vi.mock("@/hooks/generated/user-management/user-management", () => ({ useGetUserPlaylists: () => state.playlists }));
vi.mock("@/hooks/generated/playlist-management/playlist-management", () => ({ useGetPlaylist: () => ({ data: state.unlistedPlaylist }) }));
vi.mock("@/hooks/generated/group-management/group-management", () => ({
  useUpdateGroupSettings: () => ({ mutate: state.save, isPending: state.isSaving }),
}));
vi.mock("@/hooks/use-group-song-check", () => ({
  useSongChoiceCheck: (_groupId: number, _group: unknown, choice: SongChoice) => {
    state.checkedChoices.push(choice);
    return state.check;
  },
}));

const songCheck = (availableSongCount: number, requiredSongCount: number) => ({
  availableSongCount, requiredSongCount, playerCount: 2, enoughSongs: availableSongCount >= requiredSongCount,
  allSongCount: availableSongCount, confirmedSongCount: availableSongCount,
});

function notFoundError() {
  return new AxiosError("gone", undefined, undefined, undefined, {
    status: HTTP_NOT_FOUND, statusText: "", data: {}, headers: {}, config: { headers: new AxiosHeaders() },
  });
}

const onSaved = vi.fn();
const onClose = vi.fn();

function picker(group: Partial<GroupDetailDTO> = {}, preselectedPlaylistId: number | null = null, isOpen = true) {
  return (
    <LobbySongPicker
      isOpen={isOpen}
      groupId={1}
      group={{ id: 1, playlists: [], members: [], ...group } as GroupDetailDTO}
      preselectedPlaylistId={preselectedPlaylistId}
      onSaved={onSaved}
      onClose={onClose}
    />
  );
}

const openPlaylists = () => fireEvent.click(screen.getByRole("button", { name: /^Playlists/ }));
const mainButton = () => screen.getByRole("button", { name: /^(Use|Nothing|Saving)/ });
const rowNames = (listName: string) => within(screen.getByRole("list", { name: listName })).getAllByRole("checkbox").map((row) => row.closest("label")?.querySelector("strong")?.textContent);

beforeEach(() => {
  state.playlists = { data: PLAYLISTS, isLoading: false, isError: false, refetch: vi.fn(async () => ({ data: PLAYLISTS })) };
  state.unlistedPlaylist = undefined;
  state.check = { songCheck: undefined, error: null };
  state.checkedChoices = [];
  state.isSaving = false;
  state.save.mockReset();
  onSaved.mockReset();
  onClose.mockReset();
});

describe("LobbySongPicker difficulties", () => {
  it("starts with nothing chosen and a disabled button", () => {
    render(picker());
    expect(screen.getByRole("dialog", { name: "Choose songs" })).toBeVisible();
    expect(screen.getAllByRole("radio").some((radio) => (radio as HTMLInputElement).checked)).toBe(false);
    expect(mainButton()).toBeDisabled();
  });

  it.each([["Easy", "EASY"], ["Medium", "MEDIUM"], ["Hard", "HARD"]])("saves %s", (name, difficultyTier) => {
    state.save.mockImplementation((_data, options) => options.onSuccess({ id: 1 }));
    render(picker());
    fireEvent.click(screen.getByRole("radio", { name: new RegExp(`^${name}`) }));
    fireEvent.click(screen.getByRole("button", { name: `Use ${name}` }));
    expect(state.save).toHaveBeenCalledWith({ groupId: 1, data: { difficultyTier } }, expect.anything());
    expect(onSaved).toHaveBeenCalledWith({ id: 1 });
  });

  it("opens with the saved difficulty chosen and focused", () => {
    render(picker({ difficultyTier: "HARD", playlists: [PLAYLISTS[0]!] as never }));
    expect(screen.getByRole("radio", { name: /^Hard/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: /^Hard/ })).toHaveFocus();
    expect(screen.getByText("Use your own songs")).toBeVisible();
  });

  it("points to playlists when a difficulty has too few songs", () => {
    state.check = { songCheck: songCheck(12, 30), error: null };
    render(picker({ difficultyTier: "EASY" }));
    expect(screen.getByText("Not enough songs for this yet. Use your playlists.")).toBeVisible();
    expect(mainButton()).toBeDisabled();
  });
});

describe("LobbySongPicker unconfirmed years", () => {
  const partyGroup = { playlists: [PLAYLISTS[0]!] as never };

  it("asks what to do with both counts and saves the answer", () => {
    state.check = { songCheck: { ...songCheck(48, 10), confirmedSongCount: 40 }, error: null };
    render(picker(partyGroup));
    expect(screen.getByRole("group", { name: "8 songs have a year that may be wrong" })).toBeVisible();
    expect(screen.getByRole("radio", { name: /^Play all songs\s*48 songs$/ })).toBeChecked();

    fireEvent.click(screen.getByRole("radio", { name: /^Leave them out\s*40 songs$/ }));
    fireEvent.click(mainButton());
    expect(state.save).toHaveBeenCalledWith({ groupId: 1, data: { playlistIds: [PARTY_ID], confirmedYearsOnly: true } }, expect.anything());
  });

  it("opens with the saved answer and says when too few songs are left", () => {
    state.check = { songCheck: { ...songCheck(6, 10), allSongCount: 48 }, error: null };
    render(picker({ ...partyGroup, confirmedYearsOnly: true }));
    expect(screen.getByRole("radio", { name: /^Leave them out/ })).toBeChecked();
    expect(screen.getByText("Too few songs are left. Play all songs, or add 4 more.")).toBeVisible();
    expect(mainButton()).toBeDisabled();
  });

  it("asks nothing when every year is confirmed or a difficulty is chosen", () => {
    state.check = { songCheck: songCheck(48, 10), error: null };
    const { unmount } = render(picker(partyGroup));
    expect(screen.queryByText(/may be wrong/)).not.toBeInTheDocument();
    unmount();

    state.check = { songCheck: { ...songCheck(48, 10), confirmedSongCount: 40 }, error: null };
    render(picker({ difficultyTier: "EASY" }));
    expect(screen.queryByText(/may be wrong/)).not.toBeInTheDocument();
  });
});

describe("LobbySongPicker playlists", () => {
  it("keeps the choice when going back and shows it on the Playlists button", () => {
    state.check = { songCheck: songCheck(84, 10), error: null };
    render(picker({ difficultyTier: "MEDIUM" }));
    openPlaylists();
    expect(screen.getByRole("dialog", { name: "Playlists" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Back" })).toHaveFocus();
    fireEvent.click(screen.getByRole("checkbox", { name: /Party 2026/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Română hits/ }));
    expect(screen.getByText("2 chosen")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("radio", { name: /^Medium/ })).not.toBeChecked();
    expect(screen.getByText("Party 2026, Română hits")).toBeVisible();
    expect(screen.getByRole("button", { name: /^Playlists/ })).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Use 84 songs" }));
    expect(state.save).toHaveBeenCalledWith({ groupId: 1, data: { playlistIds: [PARTY_ID, ROMANIAN_ID], confirmedYearsOnly: false } }, expect.anything());
  });

  it("drops the playlists when a difficulty is chosen", () => {
    render(picker({ playlists: [PLAYLISTS[0]!] as never }));
    expect(screen.getByText("Party 2026")).toBeVisible();
    fireEvent.click(screen.getByRole("radio", { name: /^Easy/ }));
    expect(screen.getByText("Use your own songs")).toBeVisible();
    expect(mainButton()).toHaveTextContent("Use Easy");
  });

  it("keeps rows in place while ticking and moves them to the top on the next opening", () => {
    render(picker());
    openPlaylists();
    fireEvent.click(screen.getByRole("checkbox", { name: /Română hits/ }));
    expect(rowNames("All playlists")).toEqual(["80s rock", "Party 2026", "Română hits"]);
    expect(screen.queryByRole("list", { name: "Chosen" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    openPlaylists();
    expect(rowNames("Chosen")).toEqual(["Română hits"]);
    expect(rowNames("All playlists")).toEqual(["80s rock", "Party 2026"]);
    fireEvent.click(screen.getByRole("checkbox", { name: /Română hits/ }));
    expect(rowNames("Chosen")).toEqual(["Română hits"]);
  });

  it("clears the choice", () => {
    render(picker({ playlists: [PLAYLISTS[0]!] as never }));
    openPlaylists();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByText("0 chosen")).toBeVisible();
    expect(mainButton()).toBeDisabled();
  });

  it("searches without accents and says when nothing matches", () => {
    render(picker());
    openPlaylists();
    const search = screen.getByRole("searchbox", { name: "Search playlists" });
    fireEvent.change(search, { target: { value: "ROMANA" } });
    expect(rowNames("Search results")).toEqual(["Română hits"]);
    fireEvent.change(search, { target: { value: "jazz" } });
    expect(screen.getByText("No playlist has this name.")).toBeVisible();
    fireEvent.change(search, { target: { value: "" } });
    expect(rowNames("All playlists")).toHaveLength(PLAYLISTS.length);
  });

  it("says how many songs are missing and blocks the button in both pop-ups", () => {
    state.check = { songCheck: songCheck(38, 48), error: null };
    render(picker({ playlists: [PLAYLISTS[0]!] as never }));
    expect(screen.getByText("Not enough songs yet. Add 10 more.")).toBeVisible();
    expect(mainButton()).toBeDisabled();
    openPlaylists();
    expect(screen.getByText("Not enough songs yet. Add 10 more.")).toBeVisible();
    expect(mainButton()).toBeDisabled();
  });

  it("names the playlists until the server has counted the songs", () => {
    render(picker({ playlists: [PLAYLISTS[0]!] as never }));
    expect(screen.getByRole("button", { name: "Use 1 playlist" })).toBeEnabled();
  });

  it("lists many playlists", () => {
    state.playlists.data = Array.from({ length: MANY_PLAYLISTS }, (_, index) => playlist(index + 1, `Playlist ${index}`, 5));
    render(picker());
    openPlaylists();
    expect(screen.getAllByRole("checkbox")).toHaveLength(MANY_PLAYLISTS);
  });

  it("opens the list with the playlist the admin comes from", () => {
    render(picker({ difficultyTier: "EASY" }, ROCK_ID));
    expect(screen.getByRole("dialog", { name: "Playlists" })).toBeVisible();
    expect(rowNames("Chosen")).toEqual(["80s rock"]);
    expect(screen.getByRole("checkbox", { name: /80s rock/ })).toBeChecked();
  });

  it("shows a preselected playlist that is not in the admin's own list", () => {
    state.unlistedPlaylist = playlist(99, "Public party", 70);
    render(picker({}, 99));
    expect(rowNames("Chosen")).toEqual(["Public party"]);
  });
});

describe("LobbySongPicker states", () => {
  it("shows loading", () => {
    state.playlists = { ...state.playlists, data: undefined, isLoading: true };
    render(picker());
    openPlaylists();
    expect(screen.getByText("Loading playlists...")).toBeVisible();
  });

  it("offers another try after a load error", () => {
    state.playlists = { ...state.playlists, data: undefined, isError: true };
    render(picker());
    openPlaylists();
    expect(screen.getByRole("alert")).toHaveTextContent("Could not load your playlists.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.playlists.refetch).toHaveBeenCalled();
  });

  it("offers to make a playlist when there are none", () => {
    state.playlists.data = [];
    render(picker());
    openPlaylists();
    expect(screen.getByRole("link", { name: "Make a playlist" })).toHaveAttribute("href", "/playlists");
  });

  it("shows a save error and keeps the choice", () => {
    state.save.mockImplementation((_data, options) => options.onError(new Error("offline")));
    render(picker({ difficultyTier: "EASY" }));
    fireEvent.click(mainButton());
    expect(screen.getByRole("alert")).toHaveTextContent("Could not save your choice. Try again.");
    expect(screen.getByRole("radio", { name: /^Easy/ })).toBeChecked();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("blocks a second save while the first one runs", () => {
    state.isSaving = true;
    render(picker({ difficultyTier: "EASY" }));
    expect(screen.getByRole("button", { name: "Saving..." })).toBeDisabled();
  });

  it("removes a playlist that was deleted meanwhile", async () => {
    state.check = { songCheck: undefined, error: notFoundError() };
    const remainingPlaylists = [PLAYLISTS[1]!];
    state.playlists.refetch = vi.fn(async () => {
      state.playlists = { ...state.playlists, data: remainingPlaylists };
      return { data: remainingPlaylists };
    });
    await act(async () => { render(picker({ playlists: [PLAYLISTS[0]!, PLAYLISTS[1]!] as never })); });
    expect(screen.getByRole("alert")).toHaveTextContent("One of these playlists is gone. Choose again.");
    openPlaylists();
    expect(screen.getByText("1 chosen")).toBeVisible();
    expect(screen.queryByText("Party 2026")).not.toBeInTheDocument();
  });

  it("closes with Escape and the close button, and returns focus to its opener", async () => {
    const { rerender } = render(<><button type="button">Open</button>{picker({}, null, false)}</>);
    screen.getByRole("button", { name: "Open" }).focus();
    rerender(<><button type="button">Open</button>{picker()}</>);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(2);
    rerender(<><button type="button">Open</button>{picker({}, null, false)}</>);
    await waitFor(() => expect(screen.getByRole("button", { name: "Open" })).toHaveFocus());
  });
});
