import type { Metadata } from "next";
import Link from "next/link";
import { MessageCircle, Music } from "lucide-react";

export const metadata: Metadata = {
  title: { absolute: "hittiguess | Multiplayer Music Guessing Game" },
  description:
    "A multiplayer music guessing game inspired by Hitster. Hear a song, guess when it was released, and build a chronological timeline with friends.",
  alternates: {
    canonical: "/",
  },
};
import { Button } from "@/components/shadcn/button";
import { PublicFooter } from "@/components/public-footer";
import { HowToPlayButton } from "@/components/how-to-play";
import { LandingHeader } from "./landing-header";
import { LandingAuthRedirect } from "./landing-auth-redirect";
import { LandingFaq } from "./landing-faq";
import { LandingReveal } from "./landing-reveal";
import { LandingSteps } from "./landing-steps";
import "./landing.css";

const ROUND_STEPS = [
  { key: "play", title: "DJ hits play", body: "It plays on YouTube.", icon: <path d="M8 5v14l11-7z" /> },
  { key: "place", title: "You place it", body: "On your own timeline.", icon: <><path d="M12 21c-4.2-4.6-7-8.4-7-12a7 7 0 0 1 14 0c0 3.6-2.8 7.4-7 12z" /><circle cx="12" cy="9" r="2.4" /></> },
  { key: "bet", title: "Others bet", body: "Wrong guess, stolen card.", icon: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" /></> },
  { key: "reveal", title: "Reveal", body: "Artist, title and year.", icon: <><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z" /><circle cx="12" cy="12" r="3" /></> },
];

const SHOWCASE_PLAYLISTS = [
  {
    name: "Road trip",
    tiltClass: "playlist-tilt-left",
    colors: ["var(--landing-lavender)", "var(--landing-peach)", "var(--landing-pink)", "var(--landing-green)"],
  },
  {
    name: "90s night",
    tiltClass: "playlist-tilt-center",
    colors: ["var(--landing-blue)", "var(--landing-yellow)", "var(--landing-green)", "var(--landing-pink)"],
  },
  {
    name: "Wedding",
    tiltClass: "playlist-tilt-right",
    colors: ["var(--landing-peach)", "var(--landing-teal)", "var(--landing-lavender)", "var(--landing-blue)"],
  },
];

function StartAction() {
  return <Button asChild className="landing-action"><Link href="/register">Start a game</Link></Button>;
}

export default function LandingPage() {
  return (
    <div className="landing-page min-h-dvh">
      <LandingAuthRedirect />
      <LandingReveal />
      <section className="landing-hero landing-dots">
        <div className="hero-circle" aria-hidden="true" />
        <LandingHeader />
        <div className="hero-copy rise-children">
          <h1>PLACE IT.<br />GUESS IT.<br />WIN IT.</h1>
          <p className="text-pretty">Hear a song, guess the year, place it on your own timeline. Use your own playlist or one of ours.</p>
          <div className="hero-actions">
            <StartAction />
            <Link href="/join" className="landing-join-pill">Join a game with a code</Link>
          </div>
          <p className="hero-signin">or <Link href="/login">sign in</Link> · <HowToPlayButton className="hero-how-to-play">how to play</HowToPlayButton></p>
        </div>
        <div className="hero-timeline rise-children" aria-label="A music timeline with a missing year">
          <div className="timeline-card timeline-first"><div className="artist">RADIOHEAD</div><div className="year">1994</div><div className="title">Creep</div></div>
          <div className="timeline-card timeline-unknown"><div className="year">?</div></div>
          <div className="timeline-card timeline-last"><div className="artist">SNOW PATROL</div><div className="year">2006</div><div className="title">Chasing Cars</div></div>
        </div>
      </section>

      <section id="how-it-works" className="landing-round landing-dots">
        <div className="round-circle" aria-hidden="true" /><div className="round-square" aria-hidden="true" />
        <h2 className="section-title">How a round works</h2>
        <div data-reveal="" className="round-steps">
          <svg className="round-path desktop-path" viewBox="0 0 900 260" aria-hidden="true"><path d="M115,55 Q226,-10 338,105 Q450,170 562,55 Q673,-10 785,105" /></svg>
          <svg className="round-path mobile-path" viewBox="0 0 340 550" aria-hidden="true"><path d="M70,50 Q42,146 170,190 Q218,254 70,330 Q42,426 170,470" /></svg>
          {ROUND_STEPS.map((step) => <div className={`round-step step-${step.key}`} key={step.key}>
            <div className="step-icon"><svg viewBox="0 0 24 24" aria-hidden="true">{step.icon}</svg></div>
            <div className="step-label"><h3>{step.title}</h3><p>{step.body}</p></div>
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
                  {playlist.colors.map((tileColor, tileIndex) => (
                    <span key={tileIndex} style={{ background: tileColor }}>
                      <Music className="size-5" aria-hidden="true" />
                    </span>
                  ))}
                </div>
                <div className="mini-playlist-name">{playlist.name}</div>
              </div>
            ))}
          </div>
          <div className="highlight-copy">
            <h2>YOUR MUSIC.</h2>
            <p className="text-pretty">Build your <span>own playlist</span>. Import one. Play someone else&apos;s, or jump in with a ready-made difficulty tier.</p>
          </div>
        </div>
      </section>

      <section className="landing-highlight highlight-betting landing-dots">
        <div className="highlight-circle" aria-hidden="true" /><div className="highlight-square" aria-hidden="true" />
        <div data-reveal="" className="highlight-grid highlight-grid-reverse">
          <div className="highlight-copy">
            <h2>GUESS IT.<br />BET IT.</h2>
            <p className="text-pretty">Name the artist and title for a token. Save it to bet someone<span className="desktop-only"> else</span> got their placement wrong, and <span>steal the card</span> if you&apos;re right.</p>
          </div>
          <div className="highlight-visual bet-showcase" aria-hidden="true">
            <div className="bet-card bet-card-revealed">
              <div className="artist">NIRVANA</div>
              <div className="year">1991</div>
              <div className="title">Lithium</div>
            </div>
            <div className="bet-token-badge">1</div>
            <div className="bet-card bet-card-hidden">
              <div className="year">?</div>
            </div>
          </div>
        </div>
      </section>

      <section className="landing-highlight highlight-together landing-dots">
        <div className="highlight-circle" aria-hidden="true" /><div className="highlight-square" aria-hidden="true" />
        <div data-reveal="" className="highlight-grid">
          <div className="highlight-visual chat-showcase" aria-hidden="true">
            <div className="chat-bubble chat-bubble-start">No way that is 1984</div>
            <div className="chat-bubble chat-bubble-end">Bet it then</div>
            <div className="voice-indicator">
              <span className="voice-mic-circle"><MessageCircle className="size-4" aria-hidden="true" /></span>
              <span>Chat live</span>
            </div>
          </div>
          <div className="highlight-copy">
            <h2>PLAY TOGETHER.</h2>
            <p className="text-pretty">Chat while you play. <span>No ads from us and no third-party tracking.</span></p>
          </div>
        </div>
      </section>

      <LandingFaq />

      <section className="landing-ready landing-dots">
        <div className="ready-circle" aria-hidden="true" /><div className="ready-square" aria-hidden="true" />
        <div data-reveal="" className="ready-card">
          <div className="ready-copy">
            <h2 className="section-title">Ready?</h2>
            <p className="text-pretty">Start a game with your friends.</p>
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
