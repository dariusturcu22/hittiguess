import { act, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Toaster } from "./sonner";

const themeState = vi.hoisted(() => ({ resolvedTheme: "dark" as string | undefined }));

vi.mock("next-themes", () => ({ useTheme: () => themeState }));

async function showToast(show: () => void) {
  render(<Toaster />);
  act(show);
  await waitFor(() => expect(document.querySelector("[data-sonner-toast]")).not.toBeNull());
}

describe("Toaster", () => {
  beforeEach(() => {
    themeState.resolvedTheme = "dark";
    // Sonner reads the color scheme preference when no theme is resolved, and jsdom has no matchMedia.
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  });

  afterEach(() => {
    act(() => {
      toast.dismiss();
    });
    vi.unstubAllGlobals();
  });

  it.each(["dark", "light"])("passes the resolved %s theme to Sonner", async (resolvedTheme) => {
    themeState.resolvedTheme = resolvedTheme;
    await showToast(() => toast.error("Theme check"));
    expect(document.querySelector("[data-sonner-toaster]")).toHaveAttribute("data-sonner-theme", resolvedTheme);
  });

  it("renders a close button on each toast", async () => {
    await showToast(() => toast.error("Close check"));
    expect(screen.getByRole("button", { name: "Close toast" })).toBeInTheDocument();
  });

  it("sits at the top right, clear of bottom controls", async () => {
    await showToast(() => toast("Position check"));
    const toaster = document.querySelector("[data-sonner-toaster]");
    expect(toaster).toHaveAttribute("data-y-position", "top");
    expect(toaster).toHaveAttribute("data-x-position", "right");
  });

  it("stops the loading spinner for reduced motion", async () => {
    await showToast(() => toast.loading("Spinner check"));
    expect(document.querySelector("[data-sonner-toast] svg.animate-spin")).toHaveClass("motion-reduce:animate-none");
  });
});
