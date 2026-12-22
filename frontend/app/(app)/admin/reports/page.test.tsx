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

vi.mock("@/hooks/generated/admin-content-report-review/admin-content-report-review", () => ({
  useContentQueue: () => ({ data: contentItems, isLoading: false, isError: false, refetch: refetchQueue }),
  useResolveContent: () => ({ mutate: vi.fn(), isPending: false }),
  useDismissContent: () => ({ mutate: vi.fn(), isPending: false }),
  useHidePlaylist: () => ({ mutate: hideMutate, isPending: false }),
  useDeleteChatMessage: () => ({ mutate: vi.fn(), isPending: false }),
}));

describe("ReportQueuePage", () => {
  beforeEach(() => {
    reviewQueueLoading = false;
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
});
