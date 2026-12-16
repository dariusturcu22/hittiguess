import type { AxiosError } from "axios";

const SERVICE_UNAVAILABLE_STATUS = 503;

export const REGISTER_FAILED_MESSAGE =
  "Couldn't create account. Username or email may already be in use.";

type ErrorBody = { message?: string };

/**
 * The register page shows a generic message for a failed sign-up, except when the server pauses
 * registration (503), where it shows the server's waitlist message so the user knows to come back.
 */
export function registerErrorMessage(error: unknown): string {
  const response = (error as AxiosError<ErrorBody> | undefined)?.response;
  if (response?.status === SERVICE_UNAVAILABLE_STATUS && response.data?.message) {
    return response.data.message;
  }
  return REGISTER_FAILED_MESSAGE;
}
