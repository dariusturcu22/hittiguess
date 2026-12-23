import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";

import ReportQueuePage from "./page";

const resolveMutate = vi.fn();
const dismissMutate = vi.fn();
const refetchQueue = vi.fn();
const toastMocks = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
let reviewQueueLoading = false;

vi.mock("sonner", () => ({
  toast: toastMocks,
}));

let queueOpenReports: { reportId: number; reason?: string; message: string }[] = [];

const QUEUE_ITEM = {
  songId: 1,
  songTitle: "A Song",
  artistName: "An Artist",
  releaseYear: 2001,
  verificationStatus: "NEEDS_REVIEW",
  priorityTier: "REPORTED_NO_CONVERGENCE",
  openReportCount: 2,
  openReports: [],
};

vi.mock("@/hooks/generated/admin-song-report-review/admin-song-report-review", () => ({
  useReviewQueue: () => ({
    data: [{ ...QUEUE_ITEM, openReports: queueOpenReports }],
    isLoading: reviewQueueLoading,
    isError: false,
    refetch: refetchQueue,
  }),
  useResolve: () => ({ mutate: resolveMutate, isPending: false }),
  useDismiss: () => ({ mutate: dismissMutate, isPending: false }),
}));

const hideMutate = vi.fn();
let contentItems: Record<string, unknown>[] = [];
let contentTotalPages = 1;
const contentQueueParams = vi.fn();

vi.mock("@/hooks/generated/admin-content-report-review/admin-content-report-review", () => ({
  useContentQueue: (params: { page: number }) => {
    contentQueueParams(params);
    return {
      data: { items: contentItems, page: params.page, totalPages: contentTotalPages },
      isLoading: false,
      isError: false,
      refetch: refetchQueue,
    };
  },
  useResolveContent: () => ({ mutate: vi.fn(), isPending: false }),
  useDismissContent: () => ({ mutate: vi.fn(), isPending: false }),
  useHidePlaylist: () => ({ mutate: hideMutate, isPending: false }),
  useDeleteChatMessage: () => ({ mutate: vi.fn(), isPending: false }),
}));

const takeDownMutate = vi.fn();
const findTarget = vi.fn();
vi.mock("@/hooks/generated/admin-takedowns/admin-takedowns", () => ({
  useTakeDown: () => ({ mutate: takeDownMutate, isPending: false }),
  takedownTarget: (params: unknown) => findTarget(params),
}));

const suspendMutate = vi.fn();
const muteChatMutate = vi.fn();
const unmuteChatMutate = vi.fn();
let accountListsFail = false;
let chatMutedAccountItems: Record<string, unknown>[] = [];
const unsuspendMutate = vi.fn();
let suspendedAccountItems: Record<string, unknown>[] = [];

vi.mock("@/hooks/generated/admin-accounts/admin-accounts", () => ({
  getSuspendedAccountsQueryKey: () => ["suspended-accounts"],
  getChatMutedAccountsQueryKey: () => ["chat-muted-accounts"],
  useChatMutedAccounts: () => ({ data: chatMutedAccountItems, isError: accountListsFail }),
  useMuteAccountChat: () => ({ mutate: muteChatMutate, isPending: false }),
  useUnmuteAccountChat: () => ({ mutate: unmuteChatMutate, isPending: false }),
  useSuspendedAccounts: () => ({ data: suspendedAccountItems, isError: accountListsFail }),
  useSuspendAccount: () => ({ mutate: suspendMutate, isPending: false }),
  useUnsuspendAccount: () => ({ mutate: unsuspendMutate, isPending: false }),
}));

vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));

describe("ReportQueuePage", () => {
  beforeEach(() => {
    reviewQueueLoading = false;
    accountListsFail = false;
    contentTotalPages = 1;
    queueOpenReports = [];
    resolveMutate.mockReset();
    dismissMutate.mockReset();
    refetchQueue.mockReset();
    toastMocks.success.mockReset();
    toastMocks.error.mockReset();
  });

  it("shows a skeleton while the queue is loading", () => {
    reviewQueueLoading = true;
    render(<ReportQueuePage />);

    expect(screen.getByTestId("report-queue-skeleton")).toBeInTheDocument();
  });

  it("toasts on a successful resolve", async () => {
    resolveMutate.mockImplementation((_args, options) => options?.onSuccess?.());
    render(<ReportQueuePage />);

    fireEvent.click(screen.getByRole("button", { name: "Resolve" }));

    await waitFor(() => expect(toastMocks.success).toHaveBeenCalledWith("Report resolved"));
  });

  it("toasts an error when resolve fails", async () => {
    resolveMutate.mockImplementation((_args, options) => options?.onError?.());
    render(<ReportQueuePage />);

    fireEvent.click(screen.getByRole("button", { name: "Resolve" }));

    await waitFor(() =>
      expect(toastMocks.error).toHaveBeenCalledWith("Couldn't resolve that report. Try again."),
    );
  });

  it("toasts on a successful dismiss", async () => {
    dismissMutate.mockImplementation((_args, options) => options?.onSuccess?.());
    render(<ReportQueuePage />);

    fireEvent.click(screen.getByRole("button", { name: "Dismiss report" }));

    await waitFor(() => expect(toastMocks.success).toHaveBeenCalledWith("Report dismissed"));
  });

  it("lists the reasons DJs gave when skipping the song", () => {
    queueOpenReports = [
      { reportId: 1, reason: "SONG_WAS_LEAKED", message: "first" },
      { reportId: 2, reason: "BROKEN_LINK", message: "second" },
      { reportId: 3, reason: "BROKEN_LINK", message: "third" },
    ];
    render(<ReportQueuePage />);

    expect(screen.getByText("Skipped by a DJ")).toBeInTheDocument();
    expect(screen.getByText("Broken link (2), Song was leaked")).toBeInTheDocument();
  });

  it("shows no skip line for metadata reports alone", () => {
    queueOpenReports = [{ reportId: 1, message: "Wrong year" }];
    render(<ReportQueuePage />);

    expect(screen.queryByText("Skipped by a DJ")).toBeNull();
  });

  it("hides a reported playlist only after a confirmation", () => {
    contentItems = [{
      targetType: "PLAYLIST",
      targetId: 9,
      label: "A rude playlist",
      targetExists: true,
      pictureUrls: [],
      oldestReportAt: "2026-01-01T00:00:00Z",
      reports: [{ message: "Rude name", createdAt: "2026-01-01T00:00:00Z" }],
    }];
    render(<ReportQueuePage />);
    fireEvent.click(screen.getByRole("tab", { name: "Content" }));
    fireEvent.click(screen.getByRole("button", { name: "Hide from Explore" }));
    expect(hideMutate).not.toHaveBeenCalled();

    const [, confirmButton] = screen.getAllByRole("button", { name: "Hide from Explore", hidden: true });
    fireEvent.click(confirmButton);

    expect(hideMutate).toHaveBeenCalledWith({ playlistId: 9 }, expect.anything());
  });

  it("suspends the account behind a report after a confirmation", () => {
    suspendMutate.mockReset();
    suspendedAccountItems = [];
    contentItems = [{
      targetType: "USER",
      targetId: 7,
      label: "rude name",
      targetExists: true,
      accountId: 7,
      accountSuspended: false,
      pictureUrls: [],
      oldestReportAt: "2026-12-01T10:00:00Z",
      reports: [{ message: "abusive", createdAt: "2026-12-01T10:00:00Z" }],
    }];
    render(<ReportQueuePage />);
    fireEvent.click(screen.getByRole("tab", { name: "Content" }));

    fireEvent.click(screen.getByRole("button", { name: "Suspend account" }));
    expect(suspendMutate).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole("button", { name: "Suspend account" }).at(-1)!);

    expect(suspendMutate).toHaveBeenCalledWith({ userId: 7 }, expect.anything());
  });

  it("lists suspended accounts with no open report and lifts a suspension", () => {
    unsuspendMutate.mockReset();
    contentItems = [];
    suspendedAccountItems = [{ userId: 9, username: "sam", guest: true, suspendedAt: "2026-12-01T10:00:00Z" }];
    render(<ReportQueuePage />);
    fireEvent.click(screen.getByRole("tab", { name: "Content" }));

    fireEvent.click(screen.getByRole("button", { name: "Lift suspension of sam" }));

    expect(unsuspendMutate).toHaveBeenCalledWith({ userId: 9 }, expect.anything());
  });

  it("announces account lists that fail to load", () => {
    accountListsFail = true;
    render(<ReportQueuePage />);
    fireEvent.click(screen.getByRole("tab", { name: "Content" }));

    const messages = screen.getAllByRole("alert").map((alert) => alert.textContent);
    expect(messages).toEqual(expect.arrayContaining(["Failed to load the suspended accounts.", "Failed to load the muted accounts."]));
  });

  it("mutes the chat of the account behind a report and lifts a mute", () => {
    contentItems = [{
      targetType: "CHAT_MESSAGE",
      targetId: 4,
      label: "a rude message",
      targetExists: true,
      accountId: 7,
      accountSuspended: false,
      accountChatMuted: false,
      pictureUrls: [],
      oldestReportAt: "2026-12-01T10:00:00Z",
      reports: [{ message: "abusive", createdAt: "2026-12-01T10:00:00Z" }],
    }];
    suspendedAccountItems = [];
    chatMutedAccountItems = [{ userId: 9, username: "sam", guest: false }];
    render(<ReportQueuePage />);
    fireEvent.click(screen.getByRole("tab", { name: "Content" }));

    fireEvent.click(screen.getByRole("button", { name: "Mute chat" }));
    fireEvent.click(screen.getByRole("button", { name: "Unmute chat of sam" }));

    expect(muteChatMutate).toHaveBeenCalledWith({ userId: 7 }, expect.anything());
    expect(unmuteChatMutate).toHaveBeenCalledWith({ userId: 9 }, expect.anything());
  });

  it("pages through the content queue", () => {
    contentItems = [];
    contentTotalPages = 2;
    render(<ReportQueuePage />);
    fireEvent.click(screen.getByRole("tab", { name: "Content" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(contentQueueParams).toHaveBeenLastCalledWith({ page: 1, size: 20 });
  });

  it("shows uploaded pixel avatars and the remove pictures action", () => {
    contentItems = [{
      targetType: "USER",
      targetId: 42,
      label: "local-user",
      targetExists: true,
      accountId: 42,
      accountSuspended: false,
      accountChatMuted: false,
      pictureUrls: ["/api/users/42/avatar"],
      oldestReportAt: "2026-12-01T10:00:00Z",
      reports: [{ message: "bad avatar", createdAt: "2026-12-01T10:00:00Z" }],
    }];
    contentTotalPages = 1;
    render(<ReportQueuePage />);
    fireEvent.click(screen.getByRole("tab", { name: "Content" }));

    expect(screen.getByRole("img", { name: "Reported picture" })).toHaveAttribute("src", expect.stringContaining("/api/users/42/avatar"));
    expect(screen.getByRole("button", { name: "Remove pictures" })).toBeVisible();
  });
});

describe("Takedown tab", () => {
  beforeEach(() => {
    takeDownMutate.mockReset();
    findTarget.mockReset();
  });

  it("finds a linked playlist and takes it down only with a reason", async () => {
    findTarget.mockResolvedValue({ targetType: "PLAYLIST", targetId: 12, label: "Copied mix" });
    render(<ReportQueuePage />);

    fireEvent.click(screen.getByRole("tab", { name: "Takedown" }));
    fireEvent.change(screen.getByLabelText("Playlist link or id"), {
      target: { value: "https://hittiguess.com/playlists/12" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Find" }));

    const confirm = await screen.findByRole("button", { name: "Take down playlist" });
    expect(findTarget).toHaveBeenCalledWith({ targetType: "PLAYLIST", reference: "12" });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Reason or notice reference"), {
      target: { value: "Emailed notice" },
    });
    fireEvent.click(confirm);

    expect(takeDownMutate).toHaveBeenCalledWith(
      { data: { targetType: "PLAYLIST", targetId: 12, reason: "Emailed notice" } },
      expect.anything(),
    );
  });
});
