import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useRoomMicrophone } from "./use-room-microphone";

class FakeTrack extends EventTarget {
  enabled = true;
  stop = vi.fn();
}

function fakeStream(track: FakeTrack): MediaStream {
  return { getTracks: () => [track], getAudioTracks: () => [track] } as unknown as MediaStream;
}

const getUserMedia = vi.fn();
let track: FakeTrack;
let visibility: DocumentVisibilityState;

function renderMicrophone(options = { isAllowed: true, isListening: true }) {
  return renderHook((props) => useRoomMicrophone(props), { initialProps: options });
}

async function renderTurnedOn() {
  const view = renderMicrophone();
  act(() => view.result.current.turnOn());
  await waitFor(() => expect(view.result.current.stream).not.toBeNull());
  return view;
}

function changeVisibility(nextVisibility: DocumentVisibilityState) {
  visibility = nextVisibility;
  act(() => { document.dispatchEvent(new Event("visibilitychange")); });
}

describe("useRoomMicrophone", () => {
  beforeEach(() => {
    track = new FakeTrack();
    visibility = "visible";
    getUserMedia.mockReset().mockImplementation(async () => fakeStream(track));
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: undefined });
  });

  it("does not open the microphone before the player turns it on", () => {
    renderMicrophone();
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it("asks for the plain room sound without the voice clean-up", async () => {
    const { result } = await renderTurnedOn();
    expect(getUserMedia).toHaveBeenCalledWith({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    expect(result.current.hasAgreed).toBe(true);
  });

  it("reports a refused microphone and stays off", async () => {
    getUserMedia.mockRejectedValue(new DOMException("denied", "NotAllowedError"));
    const { result } = renderMicrophone();
    act(() => result.current.turnOn());
    await waitFor(() => expect(result.current.isBlocked).toBe(true));
    expect(result.current.isOn).toBe(false);
    expect(result.current.hasAgreed).toBe(false);
  });

  it("closes the microphone when the player turns it off, becomes the DJ or leaves the page", async () => {
    const turnedOff = await renderTurnedOn();
    act(() => turnedOff.result.current.turnOff());
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(turnedOff.result.current.stream).toBeNull();
    turnedOff.unmount();

    const becameDj = await renderTurnedOn();
    becameDj.rerender({ isAllowed: false, isListening: true });
    expect(track.stop).toHaveBeenCalledTimes(2);
    becameDj.unmount();

    const left = await renderTurnedOn();
    left.unmount();
    expect(track.stop).toHaveBeenCalledTimes(3);
  });

  it("closes the microphone in a hidden tab and opens it again on return", async () => {
    const { result } = await renderTurnedOn();
    changeVisibility("hidden");
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(result.current.stream).toBeNull();
    changeVisibility("visible");
    await waitFor(() => expect(result.current.stream).not.toBeNull());
  });

  it("gives silence while no sound bars are shown", async () => {
    const { rerender } = await renderTurnedOn();
    rerender({ isAllowed: true, isListening: false });
    expect(track.enabled).toBe(false);
    rerender({ isAllowed: true, isListening: true });
    expect(track.enabled).toBe(true);
  });

  it("stops a microphone that opens after the player changed their mind", async () => {
    let open: (stream: MediaStream) => void = () => {};
    getUserMedia.mockImplementation(() => new Promise<MediaStream>((resolve) => { open = resolve; }));
    const { result } = renderMicrophone();
    act(() => result.current.turnOn());
    act(() => result.current.turnOff());
    await act(async () => open(fakeStream(track)));
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(result.current.stream).toBeNull();
  });
});
