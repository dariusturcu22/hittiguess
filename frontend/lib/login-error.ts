import type { AxiosError } from "axios";

const UNAUTHORIZED_STATUS = 401;
const BAD_REQUEST_STATUS = 400;
const FORBIDDEN_STATUS = 403;
const TOO_MANY_REQUESTS_STATUS = 429;

export const INVALID_LOGIN_MESSAGE = "Invalid email or password.";
export const LOGIN_FAILED_MESSAGE = "Something went wrong. Try again.";
export const RESEND_FAILED_MESSAGE = "Couldn't send the email. Try again in a moment.";
const EMAIL_NOT_VERIFIED_MESSAGE_PREFIX = "Email not verified";
const ACCOUNT_SUSPENDED_REFUSAL = "This account is suspended";

type ErrorBody = { message?: string };

export function loginErrorMessage(error: unknown): string {
  const response = (error as AxiosError<ErrorBody> | undefined)?.response;
  const isExplainedRefusal =
    response?.status === FORBIDDEN_STATUS || response?.status === TOO_MANY_REQUESTS_STATUS;
  if (isExplainedRefusal && response?.data?.message) return response.data.message;
  const isWrongLogin = response?.status === UNAUTHORIZED_STATUS || response?.status === BAD_REQUEST_STATUS;
  return isWrongLogin ? INVALID_LOGIN_MESSAGE : LOGIN_FAILED_MESSAGE;
}

export function isEmailNotVerifiedError(error: unknown): boolean {
  const response = (error as AxiosError<ErrorBody> | undefined)?.response;
  return response?.status === FORBIDDEN_STATUS && !!response.data?.message?.startsWith(EMAIL_NOT_VERIFIED_MESSAGE_PREFIX);
}

export function isAccountSuspendedError(error: unknown): boolean {
  const response = (error as AxiosError<ErrorBody> | undefined)?.response;
  return response?.status === FORBIDDEN_STATUS && response.data?.message === ACCOUNT_SUSPENDED_REFUSAL;
}

export function resendVerificationErrorMessage(error: unknown): string {
  const response = (error as AxiosError<ErrorBody> | undefined)?.response;
  return response?.status === TOO_MANY_REQUESTS_STATUS && response.data?.message
    ? response.data.message
    : RESEND_FAILED_MESSAGE;
}
