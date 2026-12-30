import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { RoomMicrophone } from "@/hooks/use-room-microphone";
import { RoomSoundCard } from "./room-sound-button";

vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => true }));

const BUTTON = { name: "Move the bars with the music" };

function microphone(changes: Partial<RoomMicrophone> = {}): RoomMicrophone {
  return { stream: null, isOn: false, isBlocked: false, hasAgreed: false, turnOn: vi.fn(), turnOff: vi.fn(), ...changes };
}

describe("RoomSoundCard", () => {
  it("shows only the card where the bars cannot listen", () => {
    render(<RoomSoundCard microphone={null}>card</RoomSoundCard>);
    expect(screen.getByText("card")).toBeVisible();
    expect(screen.queryByRole("button", BUTTON)).toBeNull();
  });

  it("explains the microphone before it turns on", () => {
    const off = microphone();
    render(<RoomSoundCard microphone={off}>card</RoomSoundCard>);
    fireEvent.click(screen.getByRole("button", BUTTON));

    expect(screen.getByRole("dialog", { name: "Move with the music?" })).toBeVisible();
    expect(screen.getByText("The bars listen through your microphone. The sound stays on your phone.")).toBeVisible();
    expect(off.turnOn).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Turn on" }));
    expect(off.turnOn).toHaveBeenCalledTimes(1);
  });

  it("closes the question once the microphone is open", () => {
    const { rerender } = render(<RoomSoundCard microphone={microphone()}>card</RoomSoundCard>);
    fireEvent.click(screen.getByRole("button", BUTTON));
    rerender(<RoomSoundCard microphone={microphone({ isOn: true, hasAgreed: true, stream: {} as MediaStream })}>card</RoomSoundCard>);

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", BUTTON)).toHaveAttribute("aria-pressed", "true");
  });

  it("says what to do when the browser blocks the microphone", () => {
    const { rerender } = render(<RoomSoundCard microphone={microphone()}>card</RoomSoundCard>);
    fireEvent.click(screen.getByRole("button", BUTTON));
    rerender(<RoomSoundCard microphone={microphone({ isBlocked: true })}>card</RoomSoundCard>);

    expect(screen.getByRole("alert")).toHaveTextContent("The microphone is blocked. Allow it in your browser settings.");
  });

  it("turns off with one tap and asks no second time", () => {
    const on = microphone({ isOn: true, hasAgreed: true, stream: {} as MediaStream });
    const { rerender } = render(<RoomSoundCard microphone={on}>card</RoomSoundCard>);
    fireEvent.click(screen.getByRole("button", BUTTON));
    expect(on.turnOff).toHaveBeenCalledTimes(1);

    const agreed = microphone({ hasAgreed: true });
    rerender(<RoomSoundCard microphone={agreed}>card</RoomSoundCard>);
    fireEvent.click(screen.getByRole("button", BUTTON));
    expect(agreed.turnOn).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
