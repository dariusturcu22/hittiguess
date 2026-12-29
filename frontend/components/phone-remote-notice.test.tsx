import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PhoneRemoteNotice, PHONE_REMOTE_NOTICE_TEXT } from "./phone-remote-notice";

describe("PhoneRemoteNotice", () => {
  it("names the supported desktop browsers", () => {
    render(<PhoneRemoteNotice />);

    expect(screen.getByText(PHONE_REMOTE_NOTICE_TEXT)).toBeInTheDocument();
    expect(PHONE_REMOTE_NOTICE_TEXT).toContain("Chrome or Edge");
  });

  it("is hidden at and above the desktop breakpoint and shown below it", () => {
    render(<PhoneRemoteNotice />);

    expect(screen.getByTestId("phone-remote-notice").className).toContain("lg:hidden");
  });

  it("keeps the caller's extra classes", () => {
    render(<PhoneRemoteNotice className="mb-5.5 w-full" />);

    const notice = screen.getByTestId("phone-remote-notice");
    expect(notice.className).toContain("mb-5.5");
    expect(notice.className).toContain("w-full");
  });

  it("folds to one line that opens the full text", () => {
    render(<PhoneRemoteNotice isFoldable />);

    const summary = screen.getByRole("button", { name: "Playing online needs a computer." });
    expect(summary).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText(PHONE_REMOTE_NOTICE_TEXT)).not.toBeVisible();

    fireEvent.click(summary);

    expect(summary).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(PHONE_REMOTE_NOTICE_TEXT)).toBeVisible();
  });
});
