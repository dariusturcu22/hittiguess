import { act, render, renderHook } from "@testing-library/react";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useViewportSize } from "./use-viewport-size";

const INITIAL_WIDTH_PIXELS = window.innerWidth;
const RESIZED_WIDTH_PIXELS = 1440;
const SERVER_WIDTH_PIXELS = 1280;

function resizeTo(width: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
  window.dispatchEvent(new Event("resize"));
}

const PHONE_HEIGHT_PIXELS = 844;
const HEIGHT_WITH_KEYBOARD_PIXELS = 500;
const HEIGHT_WHILE_KEYBOARD_OPENS_PIXELS = 1180;
const KEYBOARD_CLOSE_MILLISECONDS = 600;

function changeHeightTo(height: number) {
  Object.defineProperty(window, "innerHeight", { configurable: true, value: height });
  window.dispatchEvent(new Event("resize"));
}

function stubTouchScreen(isTouch: boolean) {
  vi.stubGlobal("matchMedia", () => ({ matches: isTouch }));
}

describe("useViewportSize with a text field", () => {
  const field = document.createElement("input");

  beforeEach(() => {
    vi.useFakeTimers();
    document.body.append(field);
    changeHeightTo(PHONE_HEIGHT_PIXELS);
  });
  afterEach(() => {
    field.remove();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("keeps the size while the keyboard of a phone is open", () => {
    stubTouchScreen(true);
    const { result, rerender } = renderHook(() => useViewportSize());
    field.focus();
    act(() => changeHeightTo(HEIGHT_WITH_KEYBOARD_PIXELS));
    rerender();
    expect(result.current).toMatchObject({ height: PHONE_HEIGHT_PIXELS, isKeyboardOpen: true });
    act(() => changeHeightTo(PHONE_HEIGHT_PIXELS));
    expect(result.current.isKeyboardOpen).toBe(false);
  });

  it("ignores a window that is too tall while the keyboard opens", () => {
    stubTouchScreen(true);
    const { result } = renderHook(() => useViewportSize());
    field.focus();
    act(() => changeHeightTo(HEIGHT_WHILE_KEYBOARD_OPENS_PIXELS));
    act(() => changeHeightTo(PHONE_HEIGHT_PIXELS));
    expect(result.current).toMatchObject({ height: PHONE_HEIGHT_PIXELS, isKeyboardOpen: false });
  });

  it("measures again when the field is left and the window stays short", () => {
    stubTouchScreen(true);
    const { result } = renderHook(() => useViewportSize());
    field.focus();
    act(() => changeHeightTo(HEIGHT_WITH_KEYBOARD_PIXELS));
    act(() => field.blur());
    expect(result.current.height).toBe(PHONE_HEIGHT_PIXELS);
    act(() => vi.advanceTimersByTime(KEYBOARD_CLOSE_MILLISECONDS));
    expect(result.current.height).toBe(HEIGHT_WITH_KEYBOARD_PIXELS);
  });

  it("follows a phone that turns while a field is in use", () => {
    stubTouchScreen(true);
    const { result } = renderHook(() => useViewportSize());
    field.focus();
    Object.defineProperty(window, "innerHeight", { configurable: true, value: INITIAL_WIDTH_PIXELS });
    act(() => resizeTo(PHONE_HEIGHT_PIXELS));
    expect(result.current.width).toBe(PHONE_HEIGHT_PIXELS);
    act(() => resizeTo(INITIAL_WIDTH_PIXELS));
  });

  it("follows the window of a computer while a field is in use", () => {
    stubTouchScreen(false);
    const { result } = renderHook(() => useViewportSize());
    field.focus();
    act(() => changeHeightTo(HEIGHT_WITH_KEYBOARD_PIXELS));
    expect(result.current.height).toBe(HEIGHT_WITH_KEYBOARD_PIXELS);
  });
});

describe("useViewportSize", () => {
  afterEach(() => resizeTo(INITIAL_WIDTH_PIXELS));

  it("measures the real window after the server sent the page", async () => {
    vi.resetModules();
    const { useViewportSize: useFreshViewportSize } = await import("./use-viewport-size");
    const ViewportWidth = () => createElement("output", null, useFreshViewportSize().width);
    const container = document.createElement("div");
    container.innerHTML = renderToString(createElement(ViewportWidth));
    expect(container).toHaveTextContent(String(SERVER_WIDTH_PIXELS));

    render(createElement(ViewportWidth), { container, hydrate: true });

    expect(container).toHaveTextContent(String(INITIAL_WIDTH_PIXELS));
  });

  it("follows the window when it resizes", () => {
    const { result } = renderHook(() => useViewportSize());
    expect(result.current.width).toBe(INITIAL_WIDTH_PIXELS);

    act(() => resizeTo(RESIZED_WIDTH_PIXELS));

    expect(result.current.width).toBe(RESIZED_WIDTH_PIXELS);
  });
});
