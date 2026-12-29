import { useState } from "react";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BackClosesPopUp } from "@/components/back-closes-pop-up";
import { ModalSurface } from "@/components/modal-surface";
import { Sheet, SheetContent, SheetTitle } from "@/components/shadcn/sheet";

class FakeCloseWatcher {
  static active: FakeCloseWatcher[] = [];
  onclose: (() => void) | null = null;
  constructor() { FakeCloseWatcher.active.push(this); }
  destroy() { FakeCloseWatcher.active = FakeCloseWatcher.active.filter((watcher) => watcher !== this); }
}

function pressBack() {
  const watcher = FakeCloseWatcher.active.at(-1);
  act(() => {
    watcher?.destroy();
    watcher?.onclose?.();
    vi.runAllTimers();
  });
}

function TwoPopUps() {
  const [isSheetOpen, setIsSheetOpen] = useState(true);
  const [isQuestionOpen, setIsQuestionOpen] = useState(true);
  return (
    <>
      <Sheet open={isSheetOpen} onOpenChange={setIsSheetOpen}>
        <SheetContent aria-describedby={undefined}><SheetTitle>Account</SheetTitle></SheetContent>
      </Sheet>
      <ModalSurface open={isQuestionOpen} onOpenChange={setIsQuestionOpen} title="Leave?" />
    </>
  );
}

describe("BackClosesPopUp", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeCloseWatcher.active = [];
    vi.stubGlobal("CloseWatcher", FakeCloseWatcher);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("closes only the pop-up on top", () => {
    render(<TwoPopUps />);
    pressBack();
    expect(screen.queryByText("Leave?")).not.toBeInTheDocument();
    expect(screen.getByText("Account")).toBeInTheDocument();
    pressBack();
    expect(screen.queryByText("Account")).not.toBeInTheDocument();
    expect(FakeCloseWatcher.active).toHaveLength(0);
  });

  it("listens again when the pop-up stays open", () => {
    const onOpenChange = vi.fn();
    render(<ModalSurface open onOpenChange={onOpenChange} title="Saving" />);
    pressBack();
    pressBack();
    expect(onOpenChange).toHaveBeenCalledTimes(2);
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it("does nothing in a browser without a close request", () => {
    vi.stubGlobal("CloseWatcher", undefined);
    expect(() => render(<BackClosesPopUp />)).not.toThrow();
  });
});
