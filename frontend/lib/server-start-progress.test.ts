import { describe, expect, it } from "vitest";

import { NO_ANSWER_SECONDS, SLOW_START_SECONDS, USUAL_START_SECONDS, startProgress } from "./server-start-progress";

describe("startProgress", () => {
  it("starts with the first step and the usual time", () => {
    expect(startProgress(0, false)).toMatchObject({ title: "Starting the server", step: "Waking up the server", timeLeft: "About 35 s left" });
  });

  it.each([[18, "Waking up the server"], [19, "Loading the game"], [32, "Connecting you"]])("names the step at %d seconds", (seconds, step) => {
    expect(startProgress(seconds, false).step).toBe(step);
  });

  it("moves forward all the time and never looks finished before the server answers", () => {
    const fractions = Array.from({ length: NO_ANSWER_SECONDS }, (unused, second) => startProgress(second, false).fraction);
    expect(fractions).toEqual([...fractions].sort((first, second) => first - second));
    expect(Math.max(...fractions)).toBeLessThan(1);
  });

  it("never promises zero seconds", () => {
    expect(startProgress(USUAL_START_SECONDS + 1, false).timeLeft).toBe("About 1 s left");
  });

  it("says when a start is slower than usual", () => {
    expect(startProgress(SLOW_START_SECONDS, false)).toMatchObject({ message: "This takes longer than usual.", timeLeft: "Almost there" });
  });

  it("promises nothing after a very long wait", () => {
    expect(startProgress(NO_ANSWER_SECONDS, false)).toMatchObject({ message: "No answer yet. Still trying.", timeLeft: "" });
  });

  it("is full once the server answers", () => {
    expect(startProgress(5, true)).toMatchObject({ title: "Ready!", step: "Done", fraction: 1 });
  });
});
