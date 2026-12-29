import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { RevealToast } from "./reveal";

const LONG_NAME = "a-player-with-a-long-name";

function toastOf(container: HTMLElement): HTMLElement | null {
  return container.querySelector<HTMLElement>("[data-reveal-toast]");
}

describe("RevealToast", () => {
  it("shortens only the name of the player", () => {
    const { container } = render(<RevealToast text={`Correct! ${LONG_NAME} keeps it.`} name={LONG_NAME} isGoodNews />);
    expect(toastOf(container)).toHaveTextContent(`Correct! ${LONG_NAME} keeps it.`);
    expect(container.querySelector(".truncate")).toHaveTextContent(LONG_NAME);
  });

  it("shows a message without a name as it is", () => {
    const { container } = render(<RevealToast text="Wrong. Card discarded." name={LONG_NAME} isGoodNews={false} />);
    expect(toastOf(container)).toHaveTextContent("Wrong. Card discarded.");
    expect(container.querySelector(".truncate")).toBeNull();
  });
});
