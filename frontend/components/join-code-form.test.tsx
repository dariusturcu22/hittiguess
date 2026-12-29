import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { JoinCodeForm } from "./join-code-form";

const submitCode = vi.fn();

function FormWithState({ error = "", isJoining = false }: { error?: string; isJoining?: boolean }) {
  const [code, setCode] = useState("");
  return <JoinCodeForm code={code} error={error} isJoining={isJoining} onCodeChange={setCode} onSubmit={submitCode} />;
}

function typeCode(value: string) {
  fireEvent.change(screen.getByRole("textbox", { name: "Game code" }), { target: { value } });
}

function shownLetters(container: HTMLElement) {
  return [...container.querySelectorAll(".join-code-tile")].map((tile) => tile.textContent);
}

function activeTilePosition(container: HTMLElement) {
  return [...container.querySelectorAll(".join-code-tile")].findIndex((tile) => tile.hasAttribute("data-active"));
}

describe("JoinCodeForm", () => {
  beforeEach(() => submitCode.mockReset());

  it("fills one box for each letter and moves the active box along", () => {
    const { container } = render(<FormWithState />);

    expect(activeTilePosition(container)).toBe(0);
    typeCode("k");
    expect(shownLetters(container)).toEqual(["K", "", "", ""]);
    expect(activeTilePosition(container)).toBe(1);
    typeCode("Kq");
    expect(activeTilePosition(container)).toBe(2);
  });

  it("steps back when a letter is deleted", () => {
    const { container } = render(<FormWithState />);

    typeCode("KQX");
    typeCode("KQ");

    expect(shownLetters(container)).toEqual(["K", "Q", "", ""]);
    expect(activeTilePosition(container)).toBe(2);
  });

  it("accepts a pasted code with lower case, spaces and signs", () => {
    const { container } = render(<FormWithState />);

    typeCode(" kq-xz 9");

    expect(shownLetters(container)).toEqual(["K", "Q", "X", "Z"]);
  });

  it("sends a full code only", () => {
    render(<FormWithState />);

    typeCode("KQX");
    fireEvent.click(screen.getByRole("button", { name: "Join game" }));
    expect(submitCode).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox", { name: "Game code" })).toHaveFocus();

    typeCode("KQXZ");
    fireEvent.submit(screen.getByRole("textbox", { name: "Game code" }));
    expect(submitCode).toHaveBeenCalledExactlyOnceWith("KQXZ");
  });

  it("suits code suggestions and phone keyboards", () => {
    render(<FormWithState />);

    const field = screen.getByRole("textbox", { name: "Game code" });
    expect(field).toHaveAttribute("autocomplete", "one-time-code");
    expect(field).toHaveAttribute("autocapitalize", "characters");
    expect(field).toHaveAttribute("enterkeyhint", "go");
  });

  it("ties the error to the field", () => {
    render(<FormWithState error="Wrong code. Check it and try again." />);

    const field = screen.getByRole("textbox", { name: "Game code" });
    expect(field).toBeInvalid();
    expect(field).toHaveAccessibleDescription("Wrong code. Check it and try again.");
    expect(screen.getByRole("alert")).toBeVisible();
  });

  it("does not send twice while a join is running", () => {
    render(<FormWithState isJoining />);

    typeCode("KQXZ");
    fireEvent.submit(screen.getByRole("textbox", { name: "Game code" }));

    expect(submitCode).not.toHaveBeenCalled();
  });
});
