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
  // The keyboard of an iPhone makes the window shorter. A new layout would replace the field and close the keyboard.
  const isKeyboardOpening = window.innerWidth === currentSize.width && window.innerHeight < currentSize.height && isTypingOnTouchScreen();
  if (isKeyboardOpening) changeSize({ ...currentSize, isKeyboardOpen: true });
  else readViewportSize();
}

function handleFocusOut() {
  clearTimeout(keyboardCloseTimer);
  keyboardCloseTimer = setTimeout(handleResize, KEYBOARD_CLOSE_MILLISECONDS);
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) {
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
  // Nobody listened until now, so the stored size can be old.
  if (listeners.size === 0 && (currentSize.width !== window.innerWidth || currentSize.height !== window.innerHeight)) {
    currentSize = { width: window.innerWidth, height: window.innerHeight, isKeyboardOpen: false };
  }
  return currentSize;
}

// Screen classes follow the window, not a panel whose width also depends on the rails.
export function useViewportSize(): ViewportSize {
  return useSyncExternalStore(subscribe, getSnapshot, () => SERVER_VIEWPORT_SIZE);
}
