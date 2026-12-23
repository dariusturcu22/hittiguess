import { PublicHeader } from "@/components/public-header";
import { PublicFooter } from "@/components/public-footer";
import { LegalMarkdown } from "@/components/legal-markdown";
import { readPrivacyPolicy } from "@/lib/legal-documents";

export const metadata = {
  title: "Privacy Policy",
  description: "What hittiguess stores, why it is used, how long it is kept, and your privacy rights.",
  alternates: {
    canonical: "/privacy",
  },
};

export default function PrivacyPolicyPage() {
  const policy = readPrivacyPolicy();

  return (
    <div className="pub-screen min-h-dvh">
      <span
        aria-hidden="true"
        className="pub-blob h-[280px] w-[280px] -top-[140px] -end-[100px] md:h-[520px] md:w-[520px] md:-top-[220px] md:-end-[140px]"
        style={{ background: "var(--pub-teal)", opacity: 0.9 }}
      />
      <PublicHeader showHomeLink showLoginLink />

      <main className="pub-main-public">
        <section className="flex flex-col gap-3">
          <h1 className="pub-h1 text-[38px] md:text-[60px]">{policy.title || "Privacy Policy"}</h1>
          {policy.lastUpdated ? (
            <p className="text-sm text-muted-foreground tabular-nums">Last updated: {policy.lastUpdated}</p>
          ) : null}
        </section>

        <LegalMarkdown blocks={policy.blocks} />
      </main>

      <PublicFooter />
    </div>
  );
}
