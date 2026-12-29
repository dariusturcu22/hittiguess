import { useCallback } from "react";

/**
 * Returns a ref for a controlled text field. The server sends the page before it can react, so a person on a slow
 * phone can type first. The field then shows the text while its state is empty, until this passes the text on.
 */
export function useEarlyInput(setText: (text: string) => void) {
  return useCallback((field: HTMLInputElement | null) => {
    if (field?.value) setText(field.value);
  }, [setText]);
}
