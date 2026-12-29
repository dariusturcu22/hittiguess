import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { ProfileMenu } from "./profile-menu";

vi.mock("@/components/profile-picture-editor", () => ({ ProfilePictureEditor: () => null }));
vi.mock("@/components/profile-statistics", () => ({ ProfileStatistics: () => null }));
vi.mock("@/components/report-dialog", () => ({ GUEST_AUTH_PROVIDER: "GUEST" }));

const NAME_WITH_SUFFIX = "Alex#0f8fad5b-d9cb-469f-a165-70867728950e";

it.each([
  ["a guest with a taken name", { username: NAME_WITH_SUFFIX, provider: "GUEST" }, "Alex"],
  ["a guest with a number sign in the name", { username: "Alex #1", provider: "GUEST" }, "Alex #1"],
  ["an account", { username: NAME_WITH_SUFFIX, provider: "LOCAL" }, NAME_WITH_SUFFIX],
])("shows the name of %s", (_description, user, name) => {
  render(<ProfileMenu user={user} renderName={(shownName) => <h2>{shownName}</h2>} onNavigate={() => {}} onLogout={() => {}} />);

  expect(screen.getByRole("heading").textContent).toBe(name);
});
