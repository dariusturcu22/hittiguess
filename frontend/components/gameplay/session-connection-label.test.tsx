import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DROP_NOTICE_DELAY_MILLISECONDS } from "@/hooks/use-lasting-drop";
import { SessionConnectionLabel } from "./session-connection-label";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("SessionConnectionLabel", () => {
  it("shows nothing for a drop that ends within the delay", () => {
    const view = render(<SessionConnectionLabel connectionState="disconnected" />);
    act(() => vi.advanceTimersByTime(DROP_NOTICE_DELAY_MILLISECONDS - 1));
    view.rerender(<SessionConnectionLabel connectionState="connected" />);
    act(() => vi.advanceTimersByTime(DROP_NOTICE_DELAY_MILLISECONDS));
    expect(screen.queryByText("Reconnecting")).toBeNull();
  });

  it("shows after the delay, also while the state moves between retries, and hides on connect", () => {
    const view = render(<SessionConnectionLabel connectionState="disconnected" />);
    act(() => vi.advanceTimersByTime(DROP_NOTICE_DELAY_MILLISECONDS / 2));
    view.rerender(<SessionConnectionLabel connectionState="connecting" />);
    act(() => vi.advanceTimersByTime(DROP_NOTICE_DELAY_MILLISECONDS / 2));
    expect(screen.getByText("Reconnecting")).toBeVisible();
    view.rerender(<SessionConnectionLabel connectionState="connected" />);
    expect(screen.queryByText("Reconnecting")).toBeNull();
  });
});
