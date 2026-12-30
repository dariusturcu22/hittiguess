import { readFileSync } from "node:fs";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { HowToPlay } from "./how-to-play";
import { HowToPlayButton } from "./index";

const CUE_ARROW = " --> ";

vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));

function videoElement(): HTMLVideoElement {
  return screen.getByLabelText<HTMLVideoElement>("Tutorial");
}

describe("HowToPlay", () => {
  it("lists the five steps of a round in order, after the video", () => {
    render(<HowToPlay />);

    const headings = within(screen.getByRole("list")).getAllByRole("heading").map((heading) => heading.textContent);
    expect(headings).toEqual(["Listen", "Place", "Guess", "Bet", "Win"]);
    expect(screen.getByText("The DJ plays a song on YouTube.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Watch tutorial" }).compareDocumentPosition(screen.getByRole("list"))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("keeps the game parts in the pictures out of reach of the keyboard and a screen reader", () => {
    render(<HowToPlay />);

    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    for (const control of within(screen.getByRole("list")).queryAllByRole("button", { hidden: true })) {
      expect(control.closest("[inert]")).not.toBeNull();
    }
  });

  it("opens and closes all rules", () => {
    render(<HowToPlay />);
    const allRules = screen.getByRole("button", { name: "All rules" });
    expect(allRules).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("heading", { name: "Rounds" })).not.toBeInTheDocument();

    fireEvent.click(allRules);

    expect(allRules).toHaveAttribute("aria-expanded", "true");
    for (const heading of ["Rounds", "Tokens and bets", "The DJ", "One room", "Online and the audio check"]) {
      expect(screen.getByRole("heading", { name: heading })).toBeVisible();
    }
    expect(screen.getByText(/skip a song, at most 3 times a game/)).toBeVisible();
  });

  it("loads the video with captions only after a press and moves the focus to it", () => {
    render(<HowToPlay />);
    expect(screen.queryByLabelText("Tutorial")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Watch tutorial" }));

    expect(videoElement()).toHaveAttribute("src", "/tutorial/how-to-play.mp4");
    expect(videoElement()).toHaveAttribute("controls");
    expect(videoElement().querySelector("track[kind='captions']")).toHaveAttribute("src", "/tutorial/how-to-play.vtt");
    expect(videoElement()).toHaveFocus();
  });

  it("offers another try when the video does not load", () => {
    render(<HowToPlay />);
    fireEvent.click(screen.getByRole("button", { name: "Watch tutorial" }));

    fireEvent.error(videoElement());

    expect(screen.getByRole("alert")).toHaveTextContent("Video failed. Try again");
    fireEvent.click(screen.getByRole("button", { name: "Try the tutorial again" }));
    expect(videoElement()).toBeInTheDocument();
  });

  it("has captions that follow each other without a gap or an overlap", () => {
    const captions = readFileSync("public/tutorial/how-to-play.vtt", "utf8");
    const cues = captions.split("\n").filter((line) => line.includes(CUE_ARROW)).map((line) => {
      const [start, end] = line.split(CUE_ARROW);
      return { start, end };
    });
    expect(cues.length).toBeGreaterThan(0);
    cues.slice(1).forEach((cue, index) => expect(cue.start).toBe(cues[index]?.end));
  });

  it("opens the pop-up from a button and closes it", async () => {
    render(<HowToPlayButton>how to play</HowToPlayButton>);

    fireEvent.click(screen.getByRole("button", { name: "How to play" }));

    const popUp = screen.getByRole("dialog", { name: "How to play" });
    expect(await within(popUp).findByRole("button", { name: "Watch tutorial" })).toBeVisible();
    fireEvent.click(within(popUp).getByRole("button", { name: "Close how to play" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});
