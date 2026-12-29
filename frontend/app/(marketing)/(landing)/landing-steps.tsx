import Image from "next/image";

import lobbyDark from "./screenshots/lobby-dark.webp";
import lobbyLight from "./screenshots/lobby-light.webp";
import revealDark from "./screenshots/reveal-dark.webp";
import revealLight from "./screenshots/reveal-light.webp";
import roundDark from "./screenshots/round-dark.webp";
import roundLight from "./screenshots/round-light.webp";

const SCREENSHOT_WIDTH = 960;
const SCREENSHOT_HEIGHT = 600;
const SCREENSHOT_SIZES = "(max-width: 767px) 100vw, 33vw";

const PLAY_STEPS = [
  {
    title: "1. Open a lobby",
    body: "Sign up, pick your music and share the 4-letter code.",
    alt: "A lobby with three players and the code to join",
    light: lobbyLight,
    dark: lobbyDark,
  },
  {
    title: "2. Place the song",
    body: "The DJ plays it on YouTube. Put your card on your timeline by release year.",
    alt: "A timeline with a hidden card placed between two years",
    light: roundLight,
    dark: roundDark,
  },
  {
    title: "3. See the year",
    body: "The card turns over. Collect enough cards to win.",
    alt: "A revealed card showing the artist, title and year",
    light: revealLight,
    dark: revealDark,
  },
];

export function LandingSteps() {
  return (
    <section className="landing-steps landing-dots" aria-labelledby="landing-steps-title">
      <h2 id="landing-steps-title" className="section-title">Play in three steps</h2>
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
