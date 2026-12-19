import Link from "next/link";
import { PublicHeader } from "@/components/public-header";
import { PublicFooter, GITHUB_REPOSITORY_URL } from "@/components/public-footer";

export const metadata = {
  title: "About",
  description:
    "Learn about hittiguess, how rounds work, our open-source philosophy, and who builds the game.",
  alternates: {
    canonical: "/about",
  },
};

const ROUND_RULES = [
  {
    stepNumber: 1,
    background: "var(--pub-lavender)",
    rotationClass: "md:-rotate-[1.5deg]",
    text: "The DJ plays the song on YouTube without showing the title or artist.",
  },
  {
    stepNumber: 2,
    background: "var(--pub-peach)",
    rotationClass: "md:rotate-[1deg]",
    text: "The active player listens and places the card on their timeline where they think the release year fits.",
  },
  {
    stepNumber: 3,
    background: "var(--pub-green)",
    rotationClass: "md:-rotate-[1deg]",
    text: "Other players can bet a token on a different spot before the year is revealed.",
  },
  {
    stepNumber: 4,
    background: "var(--pub-yellow)",
    rotationClass: "md:rotate-[1.5deg]",
    text: "The release year is revealed. Correct placements and winning bets earn cards, and the turn passes to the next player.",
  },
];

const CORE_VALUES = [
  {
    title: "100% Free Forever",
    description:
      "No paywalls, subscriptions, or paid tiers. Every feature is free for everyone.",
  },
  {
    title: "Fully Open Source",
    description:
      "Both backend services and the web app are open source under the MIT licence. You can read the code or host your own instance.",
  },
  {
    title: "No Ads or Trackers",
    description:
      "No ads, no analytics trackers, and no third-party profiling cookies. Browser storage holds only your session and preferences.",
  },
];

export default function AboutPage() {
  return (
    <div className="pub-screen min-h-dvh">
      <span
        aria-hidden="true"
        className="pub-blob h-[320px] w-[320px] -top-[160px] -end-[120px] md:h-[560px] md:w-[560px] md:-top-[240px] md:-end-[140px]"
        style={{ background: "var(--pub-lavender)", opacity: 0.9 }}
      />
      <PublicHeader showHomeLink showLoginLink />

      <main className="pub-main-public">
        <section className="grid grid-cols-1 lg:grid-cols-[minmax(0,600px)_1fr] items-center gap-10 lg:gap-12">
          <div className="flex flex-col gap-5">
            <h1 className="pub-h1 text-[38px] md:text-[60px]">
              About{" "}
              <br />
              hittiguess
            </h1>
            <p className="pub-prose text-lg md:text-xl text-foreground font-medium leading-relaxed">
              hittiguess is a multiplayer music guessing game inspired by Hitster. Listen to tracks
              from any era or genre, guess when each one came out, and build a timeline.
            </p>
            <p className="pub-prose text-base text-muted-foreground leading-relaxed">
              Play with friends around a table or online using built-in voice and text chat.
            </p>
          </div>

          <div
            className="hidden lg:flex items-center justify-center"
            aria-hidden="true"
          >
            <div
              className="pub-card h-[176px] w-[176px] -rotate-[8deg]"
              style={{ background: "var(--pub-green)" }}
            >
              <b className="pub-card-artist">RADIOHEAD</b>
              <div className="pub-card-year">1994</div>
              <span className="pub-card-title">Creep</span>
            </div>
            <div className="pub-card pub-card-hidden h-[176px] w-[176px] rotate-[5deg] mt-8 -ms-3">
              <div className="pub-card-year text-[56px]">?</div>
            </div>
            <div
              className="pub-card h-[176px] w-[176px] -rotate-[5deg] -mt-4 -ms-3"
              style={{ background: "var(--pub-yellow)" }}
            >
              <b className="pub-card-artist">SNOW PATROL</b>
              <div className="pub-card-year">2006</div>
              <span className="pub-card-title">Chasing Cars</span>
            </div>
          </div>
        </section>

        <section className="flex flex-col gap-5">
          <h2 className="pub-h2">How a round works</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {ROUND_RULES.map((rule) => (
              <div
                key={rule.stepNumber}
                className={`pub-step-card ${rule.rotationClass}`}
                style={{ background: rule.background }}
              >
                <div className="pub-step-num tabular-nums">{rule.stepNumber}</div>
                <p className="pub-prose text-[15px] font-semibold leading-snug">{rule.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-5">
          <h2 className="pub-h2">Free, Open Source, and Private</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {CORE_VALUES.map((value) => (
              <div key={value.title} className="pub-panel flex flex-col gap-2">
                <h3 className="pub-h3 text-[var(--primary)]">{value.title}</h3>
                <p className="pub-prose text-sm text-muted-foreground leading-relaxed">
                  {value.description}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-5">
          <h2 className="pub-h2">Who builds hittiguess</h2>
          <div className="pub-panel p-6 md:p-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div className="flex flex-col gap-2">
              <p className="pub-prose text-base text-foreground leading-relaxed">
                <bdi>Darius Turcu</bdi> and open-source contributors build hittiguess on GitHub. It
                brings music timeline board games online so friends can play together from anywhere.
              </p>
              <p className="pub-prose text-sm text-muted-foreground leading-relaxed">
                You can read the code, check the docs, report bugs, or suggest playlists on GitHub.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 shrink-0">
              <a
                href={GITHUB_REPOSITORY_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="pub-btn pub-btn-primary"
              >
                View on GitHub
              </a>
              <Link href="/credits" className="pub-btn pub-btn-secondary">
                Credits &amp; Licences
              </Link>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
