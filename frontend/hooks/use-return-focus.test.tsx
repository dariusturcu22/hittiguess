import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ModalSurface } from "@/components/modal-surface";

vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));

function DialogWithoutTrigger({ hasAutoFocusField }: { hasAutoFocusField: boolean }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setIsOpen(true)}>Open</button>
      <ModalSurface open={isOpen} onOpenChange={setIsOpen} title="Sample">
        <input aria-label="Name" autoFocus={hasAutoFocusField} />
      </ModalSurface>
    </>
  );
}

afterEach(cleanup);

describe("dialog focus return", () => {
  it.each([false, true])("returns focus to the opener, with an autofocus field: %s", async (hasAutoFocusField) => {
    render(<DialogWithoutTrigger hasAutoFocusField={hasAutoFocusField} />);
    const opener = screen.getByRole("button", { name: "Open" });
    opener.focus();
    fireEvent.click(opener);

    fireEvent.keyDown(await screen.findByRole("dialog"), { key: "Escape" });

    await waitFor(() => expect(document.activeElement).toBe(opener));
  });
});
