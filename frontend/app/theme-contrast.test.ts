import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const WCAG_AA_NORMAL_TEXT_RATIO = 4.5;
const HEX_CHANNEL_MAX = 255;
const SRGB_LINEAR_THRESHOLD = 0.03928;
const SRGB_LOW_DIVISOR = 12.92;
const SRGB_OFFSET = 0.055;
const SRGB_SCALE = 1.055;
const SRGB_EXPONENT = 2.4;
const RED_LUMINANCE_WEIGHT = 0.2126;
const GREEN_LUMINANCE_WEIGHT = 0.7152;
const BLUE_LUMINANCE_WEIGHT = 0.0722;
const CONTRAST_OFFSET = 0.05;

type TokenMap = Record<string, string>;

function parseThemeTokens(cssContent: string, selector: string): TokenMap {
  const tokens: TokenMap = {};
  let searchOffset = 0;
  while (searchOffset < cssContent.length) {
    const selectorIndex = cssContent.indexOf(`${selector} {`, searchOffset);
    if (selectorIndex === -1) {
      break;
    }
    const openBrace = cssContent.indexOf("{", selectorIndex);
    const closeBrace = cssContent.indexOf("}", openBrace);
    if (openBrace === -1 || closeBrace === -1) {
      break;
    }
    const block = cssContent
      .slice(openBrace + 1, closeBrace)
      .replace(/\/\*[\s\S]*?\*\//g, "");
    for (const rawLine of block.split(";")) {
      const colonIndex = rawLine.indexOf(":");
      if (colonIndex === -1) {
        continue;
      }
      const key = rawLine.slice(0, colonIndex).trim();
      const value = rawLine.slice(colonIndex + 1).trim();
      if (key.startsWith("--") && value.startsWith("#") && value.length === 7) {
        tokens[key.slice(2)] = value.toLowerCase();
      }
    }
    searchOffset = closeBrace + 1;
  }
  return tokens;
}

function channelToLinear(hexPair: string): number {
  const normalized = Number.parseInt(hexPair, 16) / HEX_CHANNEL_MAX;
  if (normalized <= SRGB_LINEAR_THRESHOLD) {
    return normalized / SRGB_LOW_DIVISOR;
  }
  return ((normalized + SRGB_OFFSET) / SRGB_SCALE) ** SRGB_EXPONENT;
}

function relativeLuminance(hexColor: string): number {
  const cleanHex = hexColor.replace("#", "");
  const red = channelToLinear(cleanHex.slice(0, 2));
  const green = channelToLinear(cleanHex.slice(2, 4));
  const blue = channelToLinear(cleanHex.slice(4, 6));
  return RED_LUMINANCE_WEIGHT * red + GREEN_LUMINANCE_WEIGHT * green + BLUE_LUMINANCE_WEIGHT * blue;
}

function contrastRatio(firstHex: string, secondHex: string): number {
  const firstLuminance = relativeLuminance(firstHex);
  const secondLuminance = relativeLuminance(secondHex);
  const lighter = Math.max(firstLuminance, secondLuminance);
  const darker = Math.min(firstLuminance, secondLuminance);
  return (lighter + CONTRAST_OFFSET) / (darker + CONTRAST_OFFSET);
}

const TOKEN_PAIRS: readonly (readonly [string, string])[] = [
  ["foreground", "background"],
  ["foreground", "card"],
  ["foreground", "popover"],
  ["muted-foreground", "background"],
  ["muted-foreground", "card"],
  ["primary-foreground", "primary"],
  ["primary", "card"],
  ["secondary-foreground", "secondary"],
  ["accent-foreground", "accent"],
  ["warning-foreground", "warning"],
  ["destructive-foreground", "destructive"],
  ["marketing-accent", "background"],
  ["icon-muted", "background"],
  ["icon-muted", "card"],
  ["blue-foreground", "blue"],
  ["teal-foreground", "teal"],
  ["pink-foreground", "pink"],
  ["green-foreground", "green"],
  ["peach-foreground", "peach"],
  ["sidebar-foreground", "sidebar"],
  ["sidebar-primary-foreground", "sidebar-primary"],
  ["sidebar-accent-foreground", "sidebar-accent"],
];

describe("theme token contrast and typography", () => {
  const globalsCss = readFileSync(path.join(process.cwd(), "app/globals.css"), "utf8");
  const lightTokens = parseThemeTokens(globalsCss, ":root");
  const darkTokens = parseThemeTokens(globalsCss, ".dark");

  it("meets WCAG AA contrast for every light theme token pair", () => {
    for (const [foregroundToken, backgroundToken] of TOKEN_PAIRS) {
      const foreground = lightTokens[foregroundToken];
      const background = lightTokens[backgroundToken];
      expect(foreground, `Missing light token --${foregroundToken}`).toBeDefined();
      expect(background, `Missing light token --${backgroundToken}`).toBeDefined();
      const ratio = contrastRatio(foreground, background);
      expect(
        ratio,
        `Light --${foregroundToken} (${foreground}) on --${backgroundToken} (${background}) is ${ratio.toFixed(2)}:1`,
      ).toBeGreaterThanOrEqual(WCAG_AA_NORMAL_TEXT_RATIO);
    }
  });

  it("meets WCAG AA contrast for every dark theme token pair", () => {
    for (const [foregroundToken, backgroundToken] of TOKEN_PAIRS) {
      const foreground = darkTokens[foregroundToken];
      const background = darkTokens[backgroundToken];
      expect(foreground, `Missing dark token --${foregroundToken}`).toBeDefined();
      expect(background, `Missing dark token --${backgroundToken}`).toBeDefined();
      const ratio = contrastRatio(foreground, background);
      expect(
        ratio,
        `Dark --${foregroundToken} (${foreground}) on --${backgroundToken} (${background}) is ${ratio.toFixed(2)}:1`,
      ).toBeGreaterThanOrEqual(WCAG_AA_NORMAL_TEXT_RATIO);
    }
  });

  it("defines a real monospace stack for --font-mono", () => {
    const monoLine = globalsCss
      .split("\n")
      .find((line) => line.trim().startsWith("--font-mono:")) ?? "";
    expect(monoLine).toContain("monospace");
    expect(monoLine).not.toContain("Space Grotesk");
  });
});
