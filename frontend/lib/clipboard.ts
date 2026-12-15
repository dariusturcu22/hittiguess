// Fallback handles plain-HTTP LAN contexts where navigator.clipboard is unavailable.
export async function copyText(value: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      return fallbackCopy(value);
    }
  }
  return fallbackCopy(value);
}

// Mount inside the active element's parent so open dialog focus traps do not steal selection.
function fallbackCopyContainer(): HTMLElement {
  const focusedElement = document.activeElement;
  if (focusedElement instanceof HTMLElement && focusedElement !== document.body) {
    return focusedElement.parentElement ?? document.body;
  }
  return document.body;
}

function fallbackCopy(value: string): boolean {
  const previouslyFocusedElement = document.activeElement;
  const textArea = document.createElement("textarea");
  textArea.value = value;
  textArea.setAttribute("readonly", "");
  textArea.setAttribute("aria-hidden", "true");
  textArea.style.position = "fixed";
  textArea.style.top = "0";
  textArea.style.left = "0";
  textArea.style.opacity = "0";
  const container = fallbackCopyContainer();
  container.appendChild(textArea);
  textArea.focus({ preventScroll: true });
  textArea.select();
  textArea.setSelectionRange(0, value.length);
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    container.removeChild(textArea);
    if (previouslyFocusedElement instanceof HTMLElement) previouslyFocusedElement.focus({ preventScroll: true });
  }
}
