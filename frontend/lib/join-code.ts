import type { AxiosError } from "axios";

export const JOIN_CODE_LENGTH = 4;

const NON_LETTER_PATTERN = /[^A-Z]/g;
const NOT_FOUND_STATUS = 404;
const CONFLICT_STATUS = 409;
const TOO_MANY_REQUESTS_STATUS = 429;

export const WRONG_CODE_MESSAGE = "Wrong code. Check it and try again.";
export const CLOSED_GAME_MESSAGE = "This game is full or already started.";
const TOO_MANY_TRIES_MESSAGE = "Too many tries. Wait a few minutes and try again.";
const JOIN_FAILED_MESSAGE = "Something went wrong. Try again.";

// The server refuses a join with status 409 for several reasons and tells them apart only by text.
const CONFLICT_MESSAGES: Record<string, string> = {
  "You were removed from this lobby": "The host removed you from this game.",
  "You were removed from this group": "The host removed you from this game.",
  "Guests can join room-mode games only": "You need an account to join this game.",
};

interface ErrorBody {
  message?: string;
}

export function isJoinConflict(error: unknown): boolean {
  return (error as AxiosError<ErrorBody> | undefined)?.response?.status === CONFLICT_STATUS;
}

export function joinCodeErrorMessage(error: unknown): string {
  const response = (error as AxiosError<ErrorBody> | undefined)?.response;
  if (response?.status === NOT_FOUND_STATUS) return WRONG_CODE_MESSAGE;
  if (response?.status === CONFLICT_STATUS) return CONFLICT_MESSAGES[response.data?.message ?? ""] ?? CLOSED_GAME_MESSAGE;
  if (response?.status === TOO_MANY_REQUESTS_STATUS) return TOO_MANY_TRIES_MESSAGE;
  return JOIN_FAILED_MESSAGE;
}

export function normalizeJoinCode(value: string): string {
  return value.toUpperCase().replace(NON_LETTER_PATTERN, "").slice(0, JOIN_CODE_LENGTH);
}

export function isCompleteJoinCode(code: string): boolean {
  return code.length === JOIN_CODE_LENGTH;
}
