import { PublicHeader } from "@/components/public-header";
import { PublicFooter } from "@/components/public-footer";

export const metadata = {
  title: "Credits & Licences",
  description:
    "Attribution and licences for metadata providers, fonts, photos, and open-source software used in hittiguess.",
  alternates: {
    canonical: "/credits",
  },
};

const DATA_SOURCES = [
  {
    name: "MusicBrainz",
    operator: "MetaBrainz Foundation",
    website: "https://musicbrainz.org",
    accentColor: "var(--playlist-title-cba6f7)",
    licence: "CC0 1.0 Universal / CC BY-NC-SA 3.0",
    description:
      "Open music encyclopedia. Core fields (artists, recordings, release groups, and earliest release dates) are public domain under Creative Commons Zero 1.0 (CC0). Annotations and user ratings are licensed under CC BY-NC-SA 3.0.",
    fullWidth: false,
  },
  {
    name: "Discogs",
    operator: "Zink Media, LLC",
    website: "https://www.discogs.com",
    accentColor: "var(--playlist-title-fab387)",
    licence: "Discogs API Terms of Use",
    description:
      "Data provided by Discogs. Discogs is a user-built database of music recordings, catalog numbers, and release discographies accessed through the official Discogs API.",
    fullWidth: false,
  },
  {
    name: "Wikidata",
    operator: "Wikimedia Foundation",
    website: "https://www.wikidata.org",
    accentColor: "var(--playlist-title-a6e3a1)",
    licence: "CC0 1.0 Universal Public Domain Dedication",
    description:
      "Collaborative, multilingual structured knowledge base. Structured data in its main and property namespaces is under the Creative Commons Zero 1.0 Public Domain Dedication.",
    fullWidth: false,
  },
  {
    name: "Wikipedia",
    operator: "Wikimedia Foundation",
    website: "https://www.wikipedia.org",
    accentColor: "var(--playlist-title-89b4fa)",
    licence: "CC BY-SA 4.0 / GFDL",
    description:
      "Free encyclopedia written by volunteers. When structured databases disagree on a release year, Wikipedia article text for the track or album is checked. Text is licensed under CC BY-SA 4.0 and the GNU Free Documentation License (GFDL), and consulted articles are cited in song records.",
    fullWidth: false,
  },
  {
    name: "YouTube",
    operator: "Google LLC",
    website: "https://www.youtube.com",
    accentColor: "var(--playlist-title-f5c2e7)",
    licence: "YouTube Terms of Service / Google Privacy Policy",
    description:
      "Song audio, video durations, and playlist expansions use official YouTube API Services. Playback happens only on the YouTube website or official YouTube mobile apps via external links. Videos, audio, channel names, and thumbnails belong to their creators and copyright holders.",
    fullWidth: true,
  },
];

const FONTS = [
  {
    name: "Bungee",
    designer: "David Jonathan Ross",
    licence: "SIL Open Font License 1.1",
    purpose: "Display titles and hero headings",
    background: "var(--pub-lavender)",
    fontClass: "font-display",
  },
  {
    name: "Baloo 2",
    designer: "Ek Type",
    licence: "SIL Open Font License 1.1",
    purpose: "Brand logo and playful accents",
    background: "var(--pub-peach)",
    fontClass: "font-wordmark font-extrabold",
  },
  {
    name: "Space Grotesk",
    designer: "Florian Karsten",
    licence: "SIL Open Font License 1.1",
    purpose: "Primary user interface typography and body prose",
    background: "var(--pub-green)",
    fontClass: "font-sans font-bold",
  },
  {
    name: "Kanit",
    designer: "Cadson Demak",
    licence: "SIL Open Font License 1.1",
    purpose: "Timeline card preview typography",
    background: "var(--pub-blue)",
    fontClass: "font-bold",
  },
];

const CLIENT_LIBRARIES = [
  { name: "Next.js", licence: "MIT", purpose: "React framework and server routing" },
  { name: "React", licence: "MIT", purpose: "Component UI library" },
  { name: "Tailwind CSS", licence: "MIT", purpose: "Design tokens and utility styling" },
  { name: "Radix UI", licence: "MIT", purpose: "Accessible UI primitives" },
  { name: "Lucide React", licence: "ISC", purpose: "UI icons" },
  { name: "@sentry/nextjs", licence: "MIT", purpose: "Client error reporting" },
  { name: "@stomp/stompjs", licence: "Apache 2.0", purpose: "WebSocket STOMP client" },
  {
    name: "@sapphi-red/web-noise-suppressor",
    licence: "MIT / BSD 3-Clause",
    purpose: "RNNoise noise suppression worklet",
  },
];

const STOCKSNAP_PHOTO_PAGE = "https://stocksnap.io/photo/";

const PHOTOGRAPHERS = [
  { name: "Cameron Kirby", photoId: "highway-road-T90MXGQG3X" },
  { name: "Ilya Mazurkevich", photoId: "sunset-dusk-104BTS9FZE" },
  { name: "Travel Adventures", photoId: "mountain-road-3SPI2BD7HI" },
  { name: "Ellie Pritts", photoId: "palm-trees-W4RBDTE17C" },
  { name: "Victor Erixon", photoId: "skater-skateboard-01E27F6C84" },
  { name: "Mike Wilson", photoId: "parkinggarage-entry-1VPSMIA5C7" },
  { name: "Vladimir Kudinov", photoId: "building-architecture-ONN4Z188GF" },
  { name: "Paweł Bukowski", photoId: "music-concert-L695JG265J" },
  { name: "John Price", photoId: "concert-show-4LZRZTD1MC" },
  { name: "Trinity Kubassek", photoId: "people-crowd-GS695UUQZ3" },
  { name: "Thong Vo", photoId: "blurry-lights-5607D011AC" },
  { name: "Matt Bango", photoId: "dj-sound-FDQ2LRMDBP" },
];

export default function CreditsPage() {
  return (
    <div className="pub-screen min-h-dvh">
      <span
        aria-hidden="true"
        className="pub-blob h-[300px] w-[300px] -top-[140px] -end-[110px] md:h-[520px] md:w-[520px] md:-top-[220px] md:-end-[130px]"
        style={{ background: "var(--pub-blue)", opacity: 0.9 }}
      />
      <PublicHeader showHomeLink showLoginLink />

      <main className="pub-main-public">
        <section className="flex flex-col gap-4">
          <h1 className="pub-h1 text-[38px] md:text-[60px]">
            Credits &amp;{" "}
            <br />
            Licences
          </h1>
          <p className="pub-prose text-base text-muted-foreground leading-relaxed">
            hittiguess is free, open source, and runs with no ads from us and no third-party tracking. It uses public music
            databases, open fonts, free photos, and open-source libraries, all credited below.
          </p>
        </section>

        <section className="flex flex-col gap-5">
          <h2 className="pub-h2">Music &amp; Metadata Sources</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {DATA_SOURCES.map((source) => (
              <div
                key={source.name}
                className={`pub-panel flex flex-col gap-3 ${source.fullWidth ? "md:col-span-2" : ""}`}
              >
                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                  <h3 className="pub-h3 text-lg">
                    <a
                      href={source.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline underline-offset-4"
                      style={{ color: source.accentColor }}
                    >
                      <bdi>{source.name}</bdi>
                    </a>
                  </h3>
                  <span className="text-xs text-muted-foreground">
                    <bdi>{source.operator}</bdi>
                  </span>
                </div>
                <div>
                  <span
                    className="inline-block rounded-full border-2 px-3 py-0.5 text-xs font-bold"
                    style={{ borderColor: source.accentColor, color: source.accentColor }}
                  >
                    {source.licence}
                  </span>
                </div>
                <p className="pub-prose text-sm text-muted-foreground leading-relaxed">
                  {source.description}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-5">
          <h2 className="pub-h2">Typography &amp; Fonts</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {FONTS.map((font) => (
              <div
                key={font.name}
                className="pub-font-card flex flex-col gap-1.5"
                style={{ background: font.background }}
              >
                <div className={`text-xl ${font.fontClass}`}>{font.name}</div>
                <p className="text-xs font-bold">
                  Designed by <bdi>{font.designer}</bdi>
                </p>
                <p className="text-xs">{font.purpose}</p>
                <p className="text-xs font-bold mt-2">{font.licence}</p>
              </div>
            ))}
          </div>
          <p className="pub-prose text-xs text-muted-foreground">
            All four fonts use the SIL Open Font License 1.1, which allows free use, modification,
            and redistribution.
          </p>
        </section>

        <section className="flex flex-col gap-5">
          <h2 className="pub-h2">Photos</h2>
          <div className="pub-panel flex flex-col gap-3">
            <p className="pub-prose text-sm text-muted-foreground leading-relaxed">
              The playlist covers on the landing page are made of photos from StockSnap, licensed under CC0 1.0. The covers
              and their titles are invented.
            </p>
            <ul className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
              {PHOTOGRAPHERS.map((photographer) => (
                <li key={photographer.photoId}>
                  <a href={`${STOCKSNAP_PHOTO_PAGE}${photographer.photoId}`} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
                    <bdi>{photographer.name}</bdi>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="flex flex-col gap-5">
          <h2 className="pub-h2">Client Libraries &amp; Open Source Software</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-5">
            {CLIENT_LIBRARIES.map((library) => (
              <div
                key={library.name}
                className="pub-panel px-5 py-3.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <b className="block text-sm text-foreground break-words">
                    <bdi>{library.name}</bdi>
                  </b>
                  <span className="text-xs text-muted-foreground">{library.purpose}</span>
                </div>
                <span className="shrink-0 text-end text-xs font-bold text-[var(--primary)]">
                  {library.licence}
                </span>
              </div>
            ))}
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
