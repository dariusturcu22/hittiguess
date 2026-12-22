import Link from "next/link";
import { PublicHeader } from "@/components/public-header";
import {
  PublicFooter,
  CONTACT_EMAIL,
  CONTACT_MAILTO,
  GITHUB_ISSUES_URL,
  GITHUB_REPOSITORY_URL,
} from "@/components/public-footer";

export const metadata = {
  title: "Contact",
  description:
    "How to reach hittiguess, report a bug on GitHub, report abuse, or report a wrong song release year.",
  alternates: {
    canonical: "/contact",
  },
};

export default function ContactPage() {
  return (
    <div className="pub-screen min-h-dvh">
      <span
        aria-hidden="true"
        className="pub-blob h-[280px] w-[280px] -top-[140px] -end-[100px] md:h-[520px] md:w-[520px] md:-top-[220px] md:-end-[140px]"
        style={{ background: "var(--pub-teal)", opacity: 0.9 }}
      />
      <PublicHeader showHomeLink showLoginLink />

      <main className="pub-main-public">
        <section className="flex flex-col gap-4">
          <h1 className="pub-h1 text-[38px] md:text-[60px]">Contact</h1>
          <p className="pub-prose text-lg text-foreground leading-relaxed">
            Reach out for questions, privacy requests, abuse reports, bug reports, or wrong song
            release years.
          </p>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="pub-panel flex flex-col gap-3">
            <h2 className="pub-h2 text-[22px]">Email</h2>
            <p className="pub-prose text-sm text-muted-foreground leading-relaxed">
              Send general questions, privacy or data export requests, copyright notices, or abuse
              reports to the project mailbox.
            </p>
            <div className="pt-1">
              <a href={CONTACT_MAILTO} className="pub-btn pub-btn-primary">
                <bdi>{CONTACT_EMAIL}</bdi>
              </a>
            </div>
          </div>

          <div className="pub-panel flex flex-col gap-3">
            <h2 className="pub-h2 text-[22px]">GitHub issues</h2>
            <p className="pub-prose text-sm text-muted-foreground leading-relaxed">
              Report software bugs, share feature ideas, or check known issues in the public
              repository.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <a
                href={GITHUB_ISSUES_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="pub-btn pub-btn-secondary"
              >
                Open an issue on GitHub
              </a>
              <a
                href={GITHUB_REPOSITORY_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="pub-btn pub-btn-quiet"
              >
                View repository
              </a>
            </div>
          </div>
        </section>

        <section className="flex flex-col gap-5">
          <h2 className="pub-h2">Reporting a problem</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="pub-panel flex flex-col gap-2">
              <h3 className="pub-h3">Report abuse</h3>
              <p className="pub-prose text-sm text-muted-foreground leading-relaxed">
                Email{" "}
                <a href={CONTACT_MAILTO} className="pub-link">
                  <bdi>{CONTACT_EMAIL}</bdi>
                </a>{" "}
                with the group, playlist, or username involved and a short description of what
                happened. Reports are reviewed and abusive content is removed.
              </p>
            </div>

            <div className="pub-panel flex flex-col gap-2">
              <h3 className="pub-h3">Report a wrong song year</h3>
              <p className="pub-prose text-sm text-muted-foreground leading-relaxed">
                Use the Report button on the song page while signed in so the review queue receives
                the track directly. You can also email{" "}
                <a href={CONTACT_MAILTO} className="pub-link">
                  <bdi>{CONTACT_EMAIL}</bdi>
                </a>{" "}
                with the song title, artist, YouTube link, and a source for the earlier release
                year.
              </p>
            </div>

            <div className="pub-panel flex flex-col gap-2">
              <h3 className="pub-h3">Report a copyright problem</h3>
              <p className="pub-prose text-sm text-muted-foreground leading-relaxed">
                The{" "}
                <Link href="/copyright" className="pub-link">
                  copyright page
                </Link>{" "}
                lists what a notice must contain and what happens next.
              </p>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
