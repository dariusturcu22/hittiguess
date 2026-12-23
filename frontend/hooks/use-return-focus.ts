import { useCallback, useRef, useState } from "react";

const MENU_SELECTOR = '[role="menu"]';

// A menu item disappears with its menu, so the button that opened the menu takes its place.
function returnTargetFor(element: Element | null): HTMLElement | null {
  if (!(element instanceof HTMLElement) || element === document.body) return null;
  const menu = element.closest(MENU_SELECTOR);
  if (!menu) return element;
  return document.getElementById(menu.getAttribute("aria-labelledby") ?? "");
}

function focusedElement(): Element | null {
  return typeof document === "undefined" ? null : document.activeElement;
}

// Read while rendering, because a field with autoFocus takes focus before any effect runs.
export function useElementFocusedBeforeOpening(isOpen: boolean): Element | null {
  const [openState, setOpenState] = useState(() => ({ isOpen, opener: isOpen ? focusedElement() : null }));
  if (openState.isOpen !== isOpen) setOpenState({ isOpen, opener: isOpen ? focusedElement() : openState.opener });
  return openState.opener;
}

interface ReturnFocusOptions {
  openerElement?: Element | null;
  onOpenAutoFocus?: (event: Event) => void;
  onCloseAutoFocus?: (event: Event) => void;
}

/**
 * Focus handlers for a dialog that opens without a dialog trigger, which would otherwise
 * drop keyboard focus on the page body when it closes.
 */
export function useReturnFocus({ openerElement, onOpenAutoFocus, onCloseAutoFocus }: ReturnFocusOptions = {}) {
  const returnTargetReference = useRef<HTMLElement | null>(null);

  return {
    onOpenAutoFocus: useCallback((event: Event) => {
      returnTargetReference.current = returnTargetFor(document.activeElement);
      onOpenAutoFocus?.(event);
    }, [onOpenAutoFocus]),
    onCloseAutoFocus: useCallback((event: Event) => {
      onCloseAutoFocus?.(event);
      const returnTarget = openerElement === undefined ? returnTargetReference.current : returnTargetFor(openerElement);
      if (event.defaultPrevented || !returnTarget?.isConnected) return;
      event.preventDefault();
      returnTarget.focus();
    }, [onCloseAutoFocus, openerElement]),
  };
}
