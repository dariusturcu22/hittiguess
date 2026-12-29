import type { AxiosError } from "axios";

const CONFLICT_STATUS = 409;
const SERVICE_UNAVAILABLE_STATUS = 503;

export const ACCOUNT_TAKEN_MESSAGE = "That name or email is already taken.";
export const REGISTRATION_PAUSED_MESSAGE = "New accounts are paused. Try again later.";
export const REGISTER_FAILED_MESSAGE = "Something went wrong. Try again.";

export function registerErrorMessage(error: unknown): string {
  const status = (error as AxiosError | undefined)?.response?.status;
  if (status === CONFLICT_STATUS) return ACCOUNT_TAKEN_MESSAGE;
  if (status === SERVICE_UNAVAILABLE_STATUS) return REGISTRATION_PAUSED_MESSAGE;
  return REGISTER_FAILED_MESSAGE;
}
