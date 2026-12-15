import axios from "axios";

const CLIENT_ERROR_STATUS_MIN = 400;
const CLIENT_ERROR_STATUS_MAX = 499;
export const FORBIDDEN_HTTP_STATUS = 403;
export const NOT_FOUND_HTTP_STATUS = 404;
export const MAX_QUERY_RETRIES = 3;

export function queryErrorStatus(error: unknown): number | undefined {
  return axios.isAxiosError(error) ? error.response?.status : undefined;
}

export function isForbiddenOrNotFoundError(error: unknown): boolean {
  const status = queryErrorStatus(error);
  return status === FORBIDDEN_HTTP_STATUS || status === NOT_FOUND_HTTP_STATUS;
}

export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  const status = queryErrorStatus(error);
  if (status !== undefined && status >= CLIENT_ERROR_STATUS_MIN && status <= CLIENT_ERROR_STATUS_MAX) {
    return false;
  }
  return failureCount < MAX_QUERY_RETRIES;
}
