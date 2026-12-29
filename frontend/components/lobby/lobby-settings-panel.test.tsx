import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import type { MemberDTO } from "@/hooks/models/memberDTO";
import { LobbySettingsPanel, type LobbySettings } from "./lobby-settings-panel";

const ROTATING_SETTINGS: LobbySettings = { playMode: "ROOM", djMode: "ROTATING", winConditionCardCount: 10, fixedDjMemberId: undefined, tvEnabled: false, tvMemberId: undefined };
const MEMBERS: MemberDTO[] = [
  { id: 1, userId: 11, displayName: "Mara", isAdmin: true },
  { id: 2, userId: 12, displayName: "Theo" },
  { id: 3, userId: 13, displayName: "Lena" },
  { id: 4, userId: 14, displayName: "Radu" },
];
const FIXED_TEXT = /one player is the DJ for the whole game and does not guess/;

type PanelProps = Parameters<typeof LobbySettingsPanel>[0];

function panel(overrides: Partial<PanelProps> = {}) {
  return (
    <LobbySettingsPanel
      initialSettings={ROTATING_SETTINGS}
      members={MEMBERS}
      isSaving={false}
      error=""
      remotePlayModeAllowed={false}
      onSave={vi.fn()}
      onClose={vi.fn()}
      {...overrides}
    />
  );
}

const button = (name: string) => screen.getByRole("button", { name });
const cardsField = () => screen.getByRole("spinbutton", { name: "Cards to win" });

function chooseTheo() {
  fireEvent.click(button("Fixed"));
  fireEvent.click(button("Choose player"));
  fireEvent.click(screen.getByRole("radio", { name: "Theo" }));
}

beforeAll(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
});
afterEach(cleanup);

describe("LobbySettingsPanel DJ", () => {
  it("saves a rotating DJ and shows no player choice", () => {
    const onSave = vi.fn();
    render(panel({ onSave }));

    expect(button("Rotating")).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: "Choose player" })).toBeNull();
    fireEvent.click(button("Save"));

    expect(onSave).toHaveBeenCalledWith(ROTATING_SETTINGS);
  });

  it("cannot save a fixed DJ until a player is chosen", () => {
    const onSave = vi.fn();
    render(panel({ onSave }));

    fireEvent.click(button("Fixed"));
    expect(button("Save")).toBeDisabled();
    fireEvent.click(button("Choose player"));
    expect(screen.getByRole("dialog", { name: "Choose the DJ" })).toBeVisible();
    expect(screen.getAllByRole("radio")).toHaveLength(MEMBERS.length);
    fireEvent.click(screen.getByRole("radio", { name: "Theo" }));

    expect(button("DJ: Theo. Change")).toHaveFocus();
    fireEvent.click(button("Save"));
    expect(onSave).toHaveBeenCalledWith({ ...ROTATING_SETTINGS, djMode: "FIXED", fixedDjMemberId: 2 });
  });

  it("marks the chosen player in the list and goes back without a change", () => {
    render(panel());
    chooseTheo();

    fireEvent.click(button("DJ: Theo. Change"));
    expect(screen.getByRole("radio", { name: "Theo" })).toBeChecked();
    fireEvent.click(button("Back to settings"));

    expect(button("DJ: Theo. Change")).toBeVisible();
  });

  it("goes back from the list with Escape and keeps the box open", () => {
    const onClose = vi.fn();
    render(panel({ onClose }));
    fireEvent.click(button("Fixed"));
    fireEvent.click(button("Choose player"));

    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

    expect(screen.getByRole("dialog", { name: "Settings" })).toBeVisible();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("clears the choice when the chosen player leaves", () => {
    const { rerender } = render(panel());
    chooseTheo();
    expect(button("Save")).toBeEnabled();

    rerender(panel({ members: MEMBERS.filter((member) => member.displayName !== "Theo") }));

    expect(button("Choose player")).toBeVisible();
    expect(button("Save")).toBeDisabled();
  });
});

describe("LobbySettingsPanel information text", () => {
  const informationButton = () => button("What the DJ choices mean");

  it("opens on keyboard focus and closes with Escape without closing the box", () => {
    const onClose = vi.fn();
    render(panel({ onClose }));

    act(() => informationButton().focus());
    expect(screen.getByRole("tooltip")).toHaveTextContent(FIXED_TEXT);
    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("opens and closes with a tap", () => {
    render(panel());
    const tap = () => {
      fireEvent.pointerDown(informationButton(), { pointerType: "touch" });
      fireEvent.click(informationButton());
    };

    tap();
    expect(screen.getByRole("tooltip")).toHaveTextContent("Rotating: the DJ changes every turn.");
    tap();
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("opens while a mouse is over the icon", () => {
    render(panel());

    fireEvent.pointerEnter(informationButton(), { pointerType: "mouse" });
    expect(screen.getByRole("tooltip")).toBeVisible();
    fireEvent.pointerLeave(informationButton(), { pointerType: "mouse" });
    expect(screen.queryByRole("tooltip")).toBeNull();
  });
});

describe("LobbySettingsPanel cards to win", () => {
  it("steps by one card and stops at both limits", () => {
    render(panel({ initialSettings: { ...ROTATING_SETTINGS, winConditionCardCount: 14 } }));

    fireEvent.click(button("More cards"));
    expect(cardsField()).toHaveValue(15);
    expect(button("More cards")).toBeDisabled();

    fireEvent.change(cardsField(), { target: { value: "6" } });
    fireEvent.blur(cardsField());
    fireEvent.click(button("Fewer cards"));
    expect(cardsField()).toHaveValue(5);
    expect(button("Fewer cards")).toBeDisabled();
  });

  it.each([["2", 5], ["99", 15], ["", 5]])("saves %s as %i", (typed, saved) => {
    const onSave = vi.fn();
    render(panel({ onSave }));

    fireEvent.change(cardsField(), { target: { value: typed } });
    fireEvent.click(button("Save"));

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ winConditionCardCount: saved }));
  });

  it("follows a range that shrinks when players join", () => {
    const initialSettings = { ...ROTATING_SETTINGS, winConditionCardCount: 20 };
    const { rerender } = render(panel({ members: MEMBERS.slice(0, 3), initialSettings }));
    expect(screen.getByText("5 to 20")).toBeVisible();

    rerender(panel({ initialSettings }));

    expect(screen.getByText("5 to 15")).toBeVisible();
    expect(cardsField()).toHaveValue(15);
  });
});

describe("LobbySettingsPanel TV", () => {
  const tvSwitch = () => screen.getByRole("switch", { name: "Show the game on a TV" });

  function chooseTv(name: string) {
    fireEvent.click(tvSwitch());
    fireEvent.click(button("Choose the TV"));
    fireEvent.click(screen.getByRole("radio", { name }));
  }

  it("is off at first and cannot be saved until a TV is chosen", () => {
    const onSave = vi.fn();
    render(panel({ onSave }));
    expect(tvSwitch()).not.toBeChecked();
    expect(screen.queryByText("The TV does not play.")).toBeNull();

    fireEvent.click(tvSwitch());
    expect(screen.getByText("The TV does not play.")).toBeVisible();
    expect(button("Save")).toBeDisabled();
    fireEvent.click(button("Choose the TV"));
    fireEvent.click(screen.getByRole("radio", { name: "Radu" }));

    expect(button("TV: Radu. Change")).toHaveFocus();
    fireEvent.click(button("Save"));
    expect(onSave).toHaveBeenCalledWith({ ...ROTATING_SETTINGS, tvEnabled: true, tvMemberId: 4 });
  });

  it("does not offer the host or the fixed DJ as the TV", () => {
    render(panel());
    chooseTheo();
    fireEvent.click(tvSwitch());
    fireEvent.click(button("Choose the TV"));

    expect(screen.getAllByRole("radio").map((choice) => choice.textContent)).toEqual(["LLena", "RRadu"]);
  });

  it("does not offer the TV as the fixed DJ", () => {
    render(panel());
    chooseTv("Theo");
    fireEvent.click(button("Fixed"));
    fireEvent.click(button("Choose player"));

    expect(screen.queryByRole("radio", { name: "Theo" })).toBeNull();
  });

  it("leaves the TV out of the card range", () => {
    render(panel());
    expect(screen.getByText("5 to 15")).toBeVisible();

    chooseTv("Radu");

    expect(screen.getByText("5 to 20")).toBeVisible();
  });

  it("turns the TV off in remote play", () => {
    const onSave = vi.fn();
    render(panel({ onSave, remotePlayModeAllowed: true, initialSettings: { ...ROTATING_SETTINGS, tvEnabled: true, tvMemberId: 4 } }));
    expect(tvSwitch()).toBeChecked();

    fireEvent.click(button("Remote"));
    expect(screen.queryByRole("switch")).toBeNull();
    fireEvent.click(button("Save"));

    expect(onSave).toHaveBeenCalledWith({ ...ROTATING_SETTINGS, playMode: "REMOTE" });
  });

  it("says how to add a TV when nobody else is in the lobby", () => {
    render(panel({ members: MEMBERS.slice(0, 1) }));
    fireEvent.click(tvSwitch());
    fireEvent.click(button("Choose the TV"));

    expect(screen.getByText("Join this lobby on the TV with the code. Then choose it here.")).toBeVisible();
  });

  it("asks for another TV when the chosen one leaves", () => {
    const initialSettings = { ...ROTATING_SETTINGS, tvEnabled: true, tvMemberId: 4 };
    const { rerender } = render(panel({ initialSettings }));
    rerender(panel({ initialSettings, members: MEMBERS.slice(0, 3) }));

    expect(button("Choose the TV")).toBeVisible();
    expect(button("Save")).toBeDisabled();
  });
});
