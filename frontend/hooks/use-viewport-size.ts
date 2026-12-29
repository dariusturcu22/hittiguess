"use client";

import { useSyncExternalStore } from "react";

interface ViewportSize {
  width: number;
  height: number;
  // The size is the one from before the keyboard opened.
  isKeyboardOpen: boolean;
}

const SERVER_VIEWPORT_SIZE: ViewportSize = { width: 1280, height: 900, isKeyboardOpen: false };
const TOUCH_MEDIA_QUERY = "(pointer: coarse)";
const TEXT_FIELD_SELECTOR = "input, textarea, [contenteditable='true']";
// The keyboard needs a moment to close after a field loses focus.
const KEYBOARD_CLOSE_MILLISECONDS = 600;

const listeners = new Set<() => void>();
let currentSize = SERVER_VIEWPORT_SIZE;
let keyboardCloseTimer: ReturnType<typeof setTimeout> | undefined;

function isTypingOnTouchScreen(): boolean {
  return Boolean(window.matchMedia?.(TOUCH_MEDIA_QUERY).matches && document.activeElement?.matches(TEXT_FIELD_SELECTOR));
}

function changeSize(nextSize: ViewportSize) {
  const isSame = nextSize.width === currentSize.width && nextSize.height === currentSize.height && nextSize.isKeyboardOpen === currentSize.isKeyboardOpen;
  if (isSame) return;
  currentSize = nextSize;
  listeners.forEach((listener) => listener());
}

function readViewportSize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  changeSize({ width, height, isKeyboardOpen: false });
}

function handleResize() {
  // The keyboard of an iPhone makes the window shorter, and Android reports a window that is too tall while the keyboard
  // opens. A new layout would replace the field and close the keyboard, so only a turned phone changes the size.
  const isTypingInSameWidth = window.innerWidth === currentSize.width && isTypingOnTouchScreen();
  if (isTypingInSameWidth) changeSize({ ...currentSize, isKeyboardOpen: window.innerHeight < currentSize.height });
  else readViewportSize();
}

function handleFocusOut() {
  clearTimeout(keyboardCloseTimer);
  keyboardCloseTimer = setTimeout(handleResize, KEYBOARD_CLOSE_MILLISECONDS);
}

// Without a listener the stored size can be old. On a loaded page it is still the size that the server assumed.
function measureWithoutListeners() {
  if (currentSize.width === window.innerWidth && currentSize.height === window.innerHeight && !currentSize.isKeyboardOpen) return;
  currentSize = { width: window.innerWidth, height: window.innerHeight, isKeyboardOpen: false };
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) {
    measureWithoutListeners();
    window.addEventListener("resize", handleResize);
    document.addEventListener("focusout", handleFocusOut);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    window.removeEventListener("resize", handleResize);
    document.removeEventListener("focusout", handleFocusOut);
    clearTimeout(keyboardCloseTimer);
  };
}

function getSnapshot(): ViewportSize {
  if (listeners.size === 0) measureWithoutListeners();
  return currentSize;
}

// Screen classes follow the window, not a panel whose width also depends on the rails.
export function useViewportSize(): ViewportSize {
  return useSyncExternalStore(subscribe, getSnapshot, () => SERVER_VIEWPORT_SIZE);
}
