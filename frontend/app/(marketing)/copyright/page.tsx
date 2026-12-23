import { PublicHeader } from "@/components/public-header";
import { CONTACT_EMAIL, CONTACT_MAILTO, PublicFooter } from "@/components/public-footer";

export const metadata = {
  title: "Copyright",
  description: "How to send hittiguess a copyright notice, what it must contain, and what happens next.",
  alternates: {
    canonical: "/copyright",
  },
};

const NOTICE_CONTENTS = [
  "The work you own or act for, and where the original can be seen.",
  "A link to the content on hittiguess. For a picture or a name, give the username or the playlist where it appears.",
  "Your name and an email address for replies.",
  "Whether you own the rights or act for the owner.",
  "A statement that the owner has not permitted the use.",
];

export default function CopyrightPage() {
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
          <h1 className="pub-h1 text-[38px] md:text-[60px]">Copyright</h1>
          <p className="pub-prose text-lg text-foreground leading-relaxed">
            If something on hittiguess uses a work without permission, send a notice.
          </p>
        </section>

        <section className="pub-panel flex flex-col gap-3">
          <h2 className="pub-h2 text-[22px]">What hittiguess holds</h2>
          <p className="pub-prose text-sm text-muted-foreground leading-relaxed">
            hittiguess does not host music or video. A song card stores a title, an artist, a release
            year and a YouTube video ID, and the song plays on YouTube. To have a video or its audio
            removed, send the notice to YouTube. Users publish playlist names, descriptions, covers,
            display names and profile pictures on hittiguess.
          </p>
        </section>

        <section className="pub-panel flex flex-col gap-3">
          <h2 className="pub-h2 text-[22px]">What a notice must contain</h2>
          <ul className="pub-prose list-disc ps-5 text-sm text-muted-foreground leading-relaxed">
            {NOTICE_CONTENTS.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <div className="pt-1">
            <a href={CONTACT_MAILTO} className="pub-btn pub-btn-primary">
              <bdi>{CONTACT_EMAIL}</bdi>
            </a>
          </div>
        </section>

        <section className="pub-panel flex flex-col gap-3">
          <h2 className="pub-h2 text-[22px]">What happens next</h2>
          <p className="pub-prose text-sm text-muted-foreground leading-relaxed">
            The administrator reviews the notice within 7 days. An infringing playlist, song card or
            profile picture is removed for good, and the uploader is notified when a playlist or
            picture is removed. Accounts that repeatedly infringe are suspended. You can dispute a
            removal by writing to <bdi>{CONTACT_EMAIL}</bdi>. Notices stay in the project mailbox
            for 3 years, and hittiguess keeps a record of what was removed, when and why. If the
            notice lacks a detail, the reply asks for it.
          </p>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
