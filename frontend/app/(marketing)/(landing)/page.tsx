import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: { absolute: "hittiguess | Multiplayer Music Guessing Game" },
  description:
    "A multiplayer music guessing game inspired by Hitster. Hear a song, guess when it was released, and build a chronological timeline with friends.",
  alternates: {
    canonical: "/",
  },
};
import { Button } from "@/components/shadcn/button";
import { EXAMPLE_CARD_COLORS, ExampleTimeline } from "@/components/example-timeline";
import { Coin, PlayerAvatar } from "@/components/gameplay/game-pieces";
import { QuestionCard, SongCard } from "@/components/gameplay/song-card";
import { PublicFooter } from "@/components/public-footer";
import { HowToPlayButton } from "@/components/how-to-play";
import { readyMadeAvatar } from "@/lib/ready-made-pictures";
import { NINETIES_COVERS, ROAD_TRIP_COVERS, WEDDING_COVERS } from "./album-covers";
import { LandingHeader } from "./landing-header";
import { LandingFaq } from "./landing-faq";
import { LandingReveal } from "./landing-reveal";
import { LandingSteps } from "./landing-steps";
import "./landing.css";

const ROUND_STEPS = [
  { key: "play", title: "DJ hits play", body: "Out loud, for everyone.", icon: <path d="M8 5v14l11-7z" /> },
  { key: "place", title: "You place it", body: "Older or newer than your cards?", icon: <><path d="M12 21c-4.2-4.6-7-8.4-7-12a7 7 0 0 1 14 0c0 3.6-2.8 7.4-7 12z" /><circle cx="12" cy="9" r="2.4" /></> },
  { key: "bet", title: "Others bet", body: "If they think you're wrong.", icon: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" /></> },
  { key: "reveal", title: "Reveal", body: "Right? You keep it. Wrong? They can steal it.", icon: <><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z" /><circle cx="12" cy="12" r="3" /></> },
];

const SHOWCASE_PLAYLISTS = [
  { name: "Road trip", tiltClass: "playlist-tilt-left", covers: ROAD_TRIP_COVERS },
  { name: "90s night", tiltClass: "playlist-tilt-center", covers: NINETIES_COVERS },
  { name: "Wedding", tiltClass: "playlist-tilt-right", covers: WEDDING_COVERS },
];

// Sixteen players, the most that one room holds, in rows that interlock.
const CROWD_ROWS = [
  ["fox", "panda", "cat", "tiger", "frog"],
  ["owl", "lion", "rabbit", "penguin", "koala", "monkey"],
  ["unicorn", "dog", "bear", "duck", "shark"],
];

function StartAction() {
  return <Button asChild className="landing-action"><Link href="/register">Start a game</Link></Button>;
}

export default function LandingPage() {
  return (
    <div className="landing-page min-h-dvh">
      <LandingReveal />
      <section className="landing-hero landing-dots">
        <div className="hero-circle" aria-hidden="true" />
        <LandingHeader />
        <div className="hero-copy rise-children">
          <h1>Think you<br />know music?<br />Prove it.</h1>
          <p className="text-pretty">Hear a song. Guess the year. Beat your friends.</p>
          <div className="hero-actions">
            <StartAction />
            <Link href="/join" className="landing-join-pill">Join a game with a code</Link>
          </div>
          <p className="hero-signin">or <Link href="/login">sign in</Link> · <HowToPlayButton className="hero-how-to-play">how to play</HowToPlayButton></p>
        </div>
        <ExampleTimeline className="hero-timeline rise-children" label="A music timeline with a missing year" />
      </section>

      <section id="how-it-works" className="landing-round landing-dots">
        <div className="round-circle" aria-hidden="true" /><div className="round-square" aria-hidden="true" />
        <h2 className="section-title">How a round works</h2>
        <div data-reveal="" className="round-steps">
          <svg className="round-path desktop-path" viewBox="0 0 900 260" aria-hidden="true"><path d="M115,55 Q226,-10 338,105 Q450,170 562,55 Q673,-10 785,105" /></svg>
          <svg className="round-path mobile-path" viewBox="0 0 340 550" aria-hidden="true"><path d="M70,50 Q42,146 170,190 Q218,254 70,330 Q42,426 170,470" /></svg>
          {ROUND_STEPS.map((step) => <div className={`round-step step-${step.key}`} key={step.key}>
            <div className="step-icon"><svg viewBox="0 0 24 24" aria-hidden="true">{step.icon}</svg></div>
            <div className="step-label"><h3>{step.title}</h3><p className="text-balance">{step.body}</p></div>
          </div>)}
        </div>
      </section>

      <LandingSteps />

      <section className="landing-highlight highlight-music landing-dots">
        <div className="highlight-circle" aria-hidden="true" /><div className="highlight-square" aria-hidden="true" />
        <div data-reveal="" className="highlight-grid">
          <div className="highlight-visual playlist-showcase" aria-hidden="true">
            {SHOWCASE_PLAYLISTS.map((playlist) => (
              <div key={playlist.name} className={`mini-playlist ${playlist.tiltClass}`}>
                <div className="mini-playlist-grid">
                  {playlist.covers}
                </div>
                <div className="mini-playlist-name">{playlist.name}</div>
              </div>
            ))}
          </div>
          <div className="highlight-copy">
            <h2>Got a playlist?</h2>
            <p className="text-pretty">Now it&rsquo;s a game.</p>
          </div>
        </div>
      </section>

      <section className="landing-highlight highlight-betting landing-dots">
        <div className="highlight-circle" aria-hidden="true" /><div className="highlight-square" aria-hidden="true" />
        <div data-reveal="" className="highlight-grid highlight-grid-reverse">
          <div className="highlight-copy">
            <h2>Don&rsquo;t trust<br />your friends.</h2>
            <p className="text-pretty">Bet against them and steal their card.</p>
          </div>
          <div className="highlight-visual bet-showcase" aria-hidden="true">
            <SongCard artist="Nirvana" title="Lithium" year={1991} color={EXAMPLE_CARD_COLORS.blue} className="-rotate-6" />
            <Coin className="bet-token-badge" />
            <QuestionCard label="Hidden card" className="rotate-6" />
          </div>
        </div>
      </section>

      <section className="landing-highlight highlight-together landing-dots">
        <div className="highlight-circle" aria-hidden="true" /><div className="highlight-square" aria-hidden="true" />
        <div data-reveal="" className="highlight-grid">
          <div className="highlight-visual crowd-showcase" aria-hidden="true">
            {CROWD_ROWS.map((pictureIds) => (
              <div key={pictureIds.join()} className="crowd-row">
                {pictureIds.map((pictureId, columnIndex) => <PlayerAvatar key={pictureId} avatarUrl={readyMadeAvatar(pictureId)} colorIndex={columnIndex} className="crowd-player" />)}
              </div>
            ))}
          </div>
          <div className="highlight-copy">
            <h2>Bring<br />everyone.</h2>
            <p className="text-pretty">Up to 16 players. Nothing to install.</p>
          </div>
        </div>
      </section>

      <LandingFaq />

      <section className="landing-ready landing-dots">
        <div className="ready-circle" aria-hidden="true" /><div className="ready-square" aria-hidden="true" />
        <div data-reveal="" className="ready-card">
          <div className="ready-copy">
            <h2 className="section-title">Ready to prove it?</h2>
            <p className="text-pretty">Your friends are waiting.</p>
          </div>
          <div className="ready-actions">
            <StartAction />
            <Link href="/join" className="landing-join-pill">Join a game with a code</Link>
          </div>
        </div>
      </section>
      <PublicFooter />
    </div>
  );
}
