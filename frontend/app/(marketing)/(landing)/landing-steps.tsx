import Image from "next/image";

import joinDark from "./screenshots/join-dark.webp";
import joinLight from "./screenshots/join-light.webp";
import lobbyDark from "./screenshots/lobby-dark.webp";
import lobbyLight from "./screenshots/lobby-light.webp";
import roundDark from "./screenshots/round-dark.webp";
import roundLight from "./screenshots/round-light.webp";

const SCREENSHOT_WIDTH = 960;
const SCREENSHOT_HEIGHT = 600;
const SCREENSHOT_SIZES = "(max-width: 767px) 100vw, 33vw";

const PLAY_STEPS = [
  {
    title: "1. Open a lobby",
    body: "Pick easy, medium, hard or your own playlist.",
    alt: "A lobby with three players and the code to join",
    light: lobbyLight,
    dark: lobbyDark,
  },
  {
    title: "2. Share the code",
    body: "Friends join on their phones. No account needed.",
    alt: "The page where a friend enters the four letters of the code",
    light: joinLight,
    dark: joinDark,
  },
  {
    title: "3. Press start",
    body: "And see who really knows music.",
    alt: "A timeline with a hidden card placed between two years",
    light: roundLight,
    dark: roundDark,
  },
];

export function LandingSteps() {
  return (
    <section className="landing-steps landing-dots" aria-labelledby="landing-steps-title">
      <h2 id="landing-steps-title" className="section-title">Start in a minute</h2>
      <ol className="steps-list">
        {PLAY_STEPS.map((step) => (
          <li key={step.title} className="steps-item" data-reveal="">
            <div className="steps-shot">
              <Image className="shot-light" src={step.light} alt={step.alt} width={SCREENSHOT_WIDTH} height={SCREENSHOT_HEIGHT} sizes={SCREENSHOT_SIZES} />
              <Image className="shot-dark" src={step.dark} alt={step.alt} width={SCREENSHOT_WIDTH} height={SCREENSHOT_HEIGHT} sizes={SCREENSHOT_SIZES} />
            </div>
            <h3>{step.title}</h3>
            <p>{step.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
