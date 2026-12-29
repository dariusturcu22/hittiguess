import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LOGO_LINK_LABEL, LogoLink } from "./logo";

const WAVEFORM_USERS = ["components/gameplay/game-pieces.tsx", "components/gameplay/role-stages.tsx", "components/logo.tsx", "components/waveform.tsx"];

describe("LogoLink", () => {
  it.each([{ isFullPageLoad: false }, { isFullPageLoad: true }])("moves and leads home (%o)", ({ isFullPageLoad }) => {
    const { container } = render(<LogoLink isFullPageLoad={isFullPageLoad} />);

    expect(screen.getByRole("link", { name: LOGO_LINK_LABEL })).toHaveAttribute("href", "/");
    expect(container.querySelectorAll(".waveform-calm-bar")).toHaveLength(5);
  });

  it("can show the bars alone and keeps its name for screen readers", () => {
    render(<LogoLink isNameShown={false} />);

    expect(screen.getByRole("link", { name: LOGO_LINK_LABEL })).toBeInTheDocument();
    expect(screen.queryByText("hittiguess")).not.toBeInTheDocument();
  });

  it("is the only logo in the app", () => {
    const files = ["app", "components"].flatMap((directory) => readdirSync(directory, { recursive: true, encoding: "utf8" }).map((file) => join(directory, file)))
      .filter((file) => file.endsWith(".tsx") && !file.includes(".test."));

    expect(files.filter((file) => /<Waveform\b/.test(readFileSync(file, "utf8"))).filter((file) => !WAVEFORM_USERS.includes(file))).toEqual([]);
    expect(files.filter((file) => />\s*hittiguess\s*<\/(span|a|Link)>/.test(readFileSync(file, "utf8")))).toEqual(["components/logo.tsx"]);
  });
});
