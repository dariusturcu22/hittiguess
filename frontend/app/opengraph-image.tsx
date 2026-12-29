import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

import {
  HIDDEN_CARD_MARK, SONG_CARD_BORDER_PIXELS, SONG_CARD_DEFAULT_SIDE_PIXELS, SONG_CARD_MARK_RATIO, SONG_CARD_RADIUS_PIXELS,
  SONG_CARD_SHADOW_PIXELS, SONG_CARD_TEXT_COLOR, SONG_CARD_TEXT_RATIO, SONG_CARD_YEAR_RATIO,
} from "@/lib/song-card-design";

export const runtime = "nodejs";

export const size = {
  width: 1200,
  height: 630,
};

export const contentType = "image/png";

const COLORS = {
  background: "#1e1e2e",
  backgroundDot: "rgba(108, 112, 134, 0.28)",
  text: "#cdd6f4",
  ink: "#11111b",
  hiddenCard: "#313244",
  line: "#585b70",
  mauve: "#cba6f7",
  blue: "#89b4fa",
  teal: "#94e2d5",
  pink: "#f5c2e7",
  green: "#a6e3a1",
  peach: "#fab387",
  yellow: "#f9e2af",
};

const FONTS = {
  brand: "Baloo 2",
  display: "Bungee",
  text: "Space Grotesk",
};

const DOT_PATTERN = { spacing: 40, radius: 3.5 };

const BLOBS = [
  { diameter: 420, color: COLORS.mauve, position: { right: -160, top: -250 } },
  { diameter: 300, color: COLORS.blue, position: { left: -130, bottom: -200 } },
  { diameter: 240, color: COLORS.teal, position: { right: -100, bottom: -160 } },
];

const CARD_SIZE = 204;
const CARD_TOP = 282;
const CARD_SCALE = CARD_SIZE / SONG_CARD_DEFAULT_SIDE_PIXELS;
const CARD_RADIUS = SONG_CARD_RADIUS_PIXELS * CARD_SCALE;
const CARD_BORDER = SONG_CARD_BORDER_PIXELS * CARD_SCALE;
const CARD_SHADOW_OFFSET = SONG_CARD_SHADOW_PIXELS * CARD_SCALE;
const CARD_SHADOW = `${CARD_SHADOW_OFFSET}px ${CARD_SHADOW_OFFSET}px 0 ${COLORS.ink}`;
const CARD_TEXT_SIZE = CARD_SIZE * SONG_CARD_TEXT_RATIO;
const CARD_YEAR_SIZE = CARD_SIZE * SONG_CARD_YEAR_RATIO;
const HIDDEN_CARD = { left: 512, top: 232, rotation: -7 };
const GAP_LEFT = 498;

const REVEALED_CARDS = [
  { left: 42, color: COLORS.pink, artist: "BLONDIE", year: "1978", title: "Heart of Glass" },
  { left: 270, color: COLORS.green, artist: "RADIOHEAD", year: "1994", title: "My Iron Lung" },
  { left: 726, color: COLORS.yellow, artist: "SNOW PATROL", year: "2006", title: "Chasing Cars" },
  { left: 954, color: COLORS.blue, artist: "DUA LIPA", year: "2020", title: "Levitating" },
];

const TIMELINE = { top: 546, height: 12, dotTop: 537, dotSize: 30, dotBorder: 6 };

const TIMELINE_DOTS = [
  { center: 144, color: COLORS.pink },
  { center: 372, color: COLORS.green },
  { center: 600, color: COLORS.peach },
  { center: 828, color: COLORS.yellow },
  { center: 1056, color: COLORS.blue },
];

const BRAND_MARK_SIZE = 67;

function svgDataUri(svg: string) {
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

const dotPatternUri = svgDataUri(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size.width}" height="${size.height}">` +
    `<defs><pattern id="dots" width="${DOT_PATTERN.spacing}" height="${DOT_PATTERN.spacing}" patternUnits="userSpaceOnUse">` +
    `<circle cx="${DOT_PATTERN.spacing / 2}" cy="${DOT_PATTERN.spacing / 2}" r="${DOT_PATTERN.radius}" fill="${COLORS.backgroundDot}"/>` +
    `</pattern></defs><rect width="100%" height="100%" fill="url(#dots)"/></svg>`,
);

const cardFrame = {
  position: "absolute",
  width: CARD_SIZE,
  height: CARD_SIZE,
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  borderRadius: CARD_RADIUS,
} as const;

export default async function OpenGraphImage() {
  const [brandFont, displayFont, textFont, brandMark] = await Promise.all([
    readFile(join(process.cwd(), "app/fonts/baloo-2-800.ttf")),
    readFile(join(process.cwd(), "app/fonts/bungee-400.ttf")),
    readFile(join(process.cwd(), "app/fonts/space-grotesk-700.ttf")),
    readFile(join(process.cwd(), "public/brand/hittiguess-mark-for-dark-bg.svg"), "utf8"),
  ]);

  return new ImageResponse(
    (
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          display: "flex",
          overflow: "hidden",
          backgroundColor: COLORS.background,
          color: COLORS.text,
          fontFamily: FONTS.text,
        }}
      >
        <img
          alt=""
          src={dotPatternUri}
          width={size.width}
          height={size.height}
          style={{ position: "absolute", left: 0, top: 0 }}
        />

        {BLOBS.map((blob) => (
          <div
            key={blob.color}
            style={{
              position: "absolute",
              width: blob.diameter,
              height: blob.diameter,
              borderRadius: blob.diameter / 2,
              backgroundColor: blob.color,
              ...blob.position,
            }}
          />
        ))}

        <div
          style={{
            position: "absolute",
            left: 0,
            top: 58,
            width: size.width,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 22,
            fontFamily: FONTS.brand,
            fontSize: 74,
          }}
        >
          <img alt="" src={svgDataUri(brandMark)} width={BRAND_MARK_SIZE} height={BRAND_MARK_SIZE} />
          hittiguess
        </div>

        {REVEALED_CARDS.map((card) => (
          <div
            key={card.year}
            style={{
              ...cardFrame,
              left: card.left,
              top: CARD_TOP,
              justifyContent: "space-between",
              padding: "32px 8px",
              border: `${CARD_BORDER}px solid ${COLORS.background}`,
              boxShadow: CARD_SHADOW,
              backgroundColor: card.color,
              color: SONG_CARD_TEXT_COLOR,
            }}
          >
            <div style={{ fontSize: CARD_TEXT_SIZE, lineHeight: 1.15 }}>{card.artist}</div>
            <div style={{ fontFamily: FONTS.display, fontSize: CARD_YEAR_SIZE, lineHeight: 1 }}>{card.year}</div>
            <div style={{ fontSize: CARD_TEXT_SIZE, lineHeight: 1.15 }}>{card.title}</div>
          </div>
        ))}

        <div style={{ ...cardFrame, left: GAP_LEFT, top: CARD_TOP, border: `7px dashed ${COLORS.peach}` }} />
        <div
          style={{
            ...cardFrame,
            left: HIDDEN_CARD.left,
            top: HIDDEN_CARD.top,
            justifyContent: "center",
            border: `${CARD_BORDER}px solid ${COLORS.peach}`,
            boxShadow: CARD_SHADOW,
            backgroundColor: COLORS.hiddenCard,
            color: COLORS.peach,
            fontFamily: FONTS.display,
            fontSize: CARD_SIZE * SONG_CARD_MARK_RATIO,
            transform: `rotate(${HIDDEN_CARD.rotation}deg)`,
          }}
        >
          {HIDDEN_CARD_MARK}
        </div>

        <div
          style={{
            position: "absolute",
            left: 0,
            top: TIMELINE.top,
            width: size.width,
            height: TIMELINE.height,
            backgroundColor: COLORS.line,
          }}
        />
        {TIMELINE_DOTS.map((dot) => (
          <div
            key={dot.center}
            style={{
              position: "absolute",
              left: dot.center - TIMELINE.dotSize / 2,
              top: TIMELINE.dotTop,
              width: TIMELINE.dotSize,
              height: TIMELINE.dotSize,
              borderRadius: TIMELINE.dotSize / 2,
              border: `${TIMELINE.dotBorder}px solid ${COLORS.ink}`,
              backgroundColor: dot.color,
            }}
          />
        ))}
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: FONTS.brand, data: brandFont, weight: 800, style: "normal" },
        { name: FONTS.display, data: displayFont, weight: 400, style: "normal" },
        { name: FONTS.text, data: textFont, weight: 700, style: "normal" },
      ],
    },
  );
}
