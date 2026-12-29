import { computeGameplayCardSize, PHONE_CARD_SIZE_PIXELS, PHONE_HIDDEN_CARD_SIZE_PIXELS, TABLET_CARD_SIZE_PIXELS, TABLET_MINIMUM_WIDTH_PIXELS } from "./gameplay-layout";

// phone: the normal phone screen. wide: tablets and computers. compact: little room for the text size in use.
export type GameLayoutKind = "phone" | "wide" | "compact";

export interface GameScreenLayout {
  kind: GameLayoutKind;
  cardSizePixels: number;
  handSizePixels: number;
  // The compact controls sit in one column on a narrow screen and in one row on a wide one.
  isStacked: boolean;
  hasRoomForOwnStrip: boolean;
  // The title of a narrow compact header needs its own row, except the short title of a player who places a card.
  isStatusOnOwnRow: boolean;
}

const COMPACT_MAXIMUM_WIDTH_PIXELS = 340;
const COMPACT_MAXIMUM_HEIGHT_PIXELS = 600;
const STACKED_MAXIMUM_WIDTH_PIXELS = 560;
const MINIMUM_CARD_SIZE_PIXELS = 88;
const MINIMUM_HAND_SIZE_PIXELS = 60;
const HAND_TO_CARD_RATIO = 0.5;

// On a short phone the held card shrinks, so it does not cover the clock above it.
const PHONE_CLOCK_BOTTOM_PIXELS = 156;
const PHONE_TIMELINE_LABEL_HEIGHT_PIXELS = 32;

const WIDE_TOP_PADDING_RATIO = 0.024;
const WIDE_STATUS_HEIGHT_PIXELS = 88;
const WIDE_OWNER_LABEL_HEIGHT_PIXELS = 36;
const WIDE_HAND_MARGIN_PIXELS = 16;
// The guess fields, the Lock in button and the bottom row, with their gaps.
const WIDE_CONTROLS_HEIGHT_PIXELS = 210;

const COMPACT_HEADER_TEXT_HEIGHT_PIXELS = 36;
const COMPACT_HEADER_MINIMUM_HEIGHT_PIXELS = 40;
const COMPACT_STACKED_FIELDS_HEIGHT_PIXELS = 94;
const COMPACT_FIELDS_HEIGHT_PIXELS = 44;
// The arrows, the instruction and the Skip bet button of a narrow screen, with their gaps.
const COMPACT_STACKED_BET_HEIGHT_PIXELS = 158;
const COMPACT_FOOTER_HEIGHT_PIXELS = 40;
const COMPACT_SPACING_PIXELS = 34;
const COMPACT_TRACK_PADDING_PIXELS = 20;
const COMPACT_STRIP_HEIGHT_PIXELS = 82;

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(value, maximum));
}

function wideLayout(width: number, height: number, textScale: number): GameScreenLayout {
  const roomAboveCard = height / 2 - height * WIDE_TOP_PADDING_RATIO - (WIDE_STATUS_HEIGHT_PIXELS + WIDE_OWNER_LABEL_HEIGHT_PIXELS) * textScale - WIDE_HAND_MARGIN_PIXELS;
  const largestCardSize = 2 * Math.min(roomAboveCard - MINIMUM_HAND_SIZE_PIXELS, height / 2 - WIDE_CONTROLS_HEIGHT_PIXELS);
  const heightLimitedCardSize = computeGameplayCardSize(width, height);
  const textCardSize = Math.min(heightLimitedCardSize * textScale, computeGameplayCardSize(Number.POSITIVE_INFINITY, height));
  const cardSizePixels = Math.round(clamp(textCardSize, MINIMUM_CARD_SIZE_PIXELS, largestCardSize));
  const handSizePixels = Math.round(clamp(cardSizePixels * HAND_TO_CARD_RATIO, MINIMUM_HAND_SIZE_PIXELS, roomAboveCard - cardSizePixels / 2));
  return { kind: "wide", cardSizePixels, handSizePixels, isStacked: false, hasRoomForOwnStrip: true, isStatusOnOwnRow: false };
}

function compactLayout({ width, height, textScale, hasVoiceButton, isPlacing, isCardLocked }: Required<GameScreenLayoutInput>): GameScreenLayout {
  const isStacked = width / textScale < STACKED_MAXIMUM_WIDTH_PIXELS;
  const isStatusOnOwnRow = isStacked && (hasVoiceButton || !isPlacing || isCardLocked);
  const handReserve = isPlacing && !isCardLocked ? MINIMUM_HAND_SIZE_PIXELS : 0;
  const statusHeight = COMPACT_HEADER_TEXT_HEIGHT_PIXELS * textScale;
  const headerHeight = isStatusOnOwnRow ? COMPACT_HEADER_MINIMUM_HEIGHT_PIXELS + statusHeight : Math.max(COMPACT_HEADER_MINIMUM_HEIGHT_PIXELS, statusHeight);
  const stackedHeight = isCardLocked ? COMPACT_STACKED_BET_HEIGHT_PIXELS : COMPACT_STACKED_FIELDS_HEIGHT_PIXELS;
  const fieldsHeight = isStacked ? stackedHeight : COMPACT_FIELDS_HEIGHT_PIXELS;
  const stageHeight = height - headerHeight - fieldsHeight - COMPACT_FOOTER_HEIGHT_PIXELS - COMPACT_SPACING_PIXELS;
  const normalCardSize = width < TABLET_MINIMUM_WIDTH_PIXELS ? PHONE_CARD_SIZE_PIXELS : TABLET_CARD_SIZE_PIXELS;
  const cardSizePixels = Math.round(clamp(normalCardSize * textScale, MINIMUM_CARD_SIZE_PIXELS, stageHeight - handReserve - COMPACT_TRACK_PADDING_PIXELS));
  const handRoom = stageHeight - cardSizePixels - COMPACT_TRACK_PADDING_PIXELS;
  return {
    kind: "compact",
    cardSizePixels,
    handSizePixels: Math.round(clamp(PHONE_HIDDEN_CARD_SIZE_PIXELS, MINIMUM_HAND_SIZE_PIXELS, handRoom)),
    isStacked,
    hasRoomForOwnStrip: handRoom >= COMPACT_STRIP_HEIGHT_PIXELS * textScale,
    isStatusOnOwnRow,
  };
}

export interface GameScreenLayoutInput {
  width: number;
  height: number;
  textScale?: number;
  hasVoiceButton?: boolean;
  // The player who places a card needs room for it above the timeline.
  isPlacing?: boolean;
  isCardLocked?: boolean;
}

// Page zoom shrinks the window in CSS pixels and larger text needs more of it, so both count the same.
export function computeGameScreenLayout({ width, height, textScale = 1, hasVoiceButton = false, isPlacing = true, isCardLocked = false }: GameScreenLayoutInput): GameScreenLayout {
  const roomWidth = width / textScale;
  const roomHeight = height / textScale;
  if (roomWidth < COMPACT_MAXIMUM_WIDTH_PIXELS || roomHeight < COMPACT_MAXIMUM_HEIGHT_PIXELS) return compactLayout({ width, height, textScale, hasVoiceButton, isPlacing, isCardLocked });
  if (width >= TABLET_MINIMUM_WIDTH_PIXELS) return wideLayout(width, height, textScale);
  const cardSizePixels = Math.round(PHONE_CARD_SIZE_PIXELS * textScale);
  const roomBelowClock = height / 2 - cardSizePixels / 2 - PHONE_TIMELINE_LABEL_HEIGHT_PIXELS - PHONE_CLOCK_BOTTOM_PIXELS * textScale;
  const handSizePixels = Math.round(clamp(PHONE_HIDDEN_CARD_SIZE_PIXELS, MINIMUM_HAND_SIZE_PIXELS, roomBelowClock));
  return { kind: "phone", cardSizePixels, handSizePixels, isStacked: true, hasRoomForOwnStrip: true, isStatusOnOwnRow: false };
}
