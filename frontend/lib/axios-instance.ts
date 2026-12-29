import axios, { AxiosRequestConfig, AxiosResponse, isAxiosError } from "axios";
import { clearGuestRestoreToken, hasPlayedAsGuest, isGuestSeatGone, readGuestRestoreToken, restoreGuestSessionOnce } from "@/lib/guest-restore";
import { markLoginRenewed } from "@/lib/login-freshness";
import { hasGuestSessionResultsForPath } from "@/lib/guest-results";
import { watchServer } from "@/lib/server-wake";

declare module "axios" {
  interface AxiosRequestConfig {
    skipAuthRedirect?: boolean;
  }
}

const UNAUTHORIZED_STATUS = 401;
const LOGOUT_PATH = "/auth/logout";
const SIGN_IN_PAGE = "/login";
const LANDING_PAGE = "/";
const FORBIDDEN_STATUS = 403;
const CSRF_REJECTION_PATTERN = /CSRF token/i;

function isLoginRejection(error: unknown): boolean {
  const status = isAxiosError(error) ? error.response?.status : undefined;
  return status === UNAUTHORIZED_STATUS || status === FORBIDDEN_STATUS;
}

export const AXIOS_INSTANCE = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080",
  withCredentials: true,
});

// First in line, so it sees every answer before a renewed login or a retry replaces it.
watchServer(AXIOS_INSTANCE);

AXIOS_INSTANCE.interceptors.request.use((config) => {
  const csrfToken = document.cookie
    .split("; ")
    .find((row) => row.startsWith("XSRF-TOKEN="))
    ?.split("=")[1];

  if (csrfToken) {
    config.headers["X-XSRF-TOKEN"] = csrfToken;
  }
  return config;
});

// A dead session leaves cookies behind that keep sending the visitor back to the sign-in page.
// Only the server can remove them, so it is asked to before the browser moves on.
export async function endSession(destination: string): Promise<void> {
  try {
    await AXIOS_INSTANCE.post(LOGOUT_PATH);
  } catch (logoutError) {
    console.warn("Unable to clear the ended session", logoutError);
  }
  clearGuestRestoreToken();
  window.location.replace(destination);
}

let refreshInFlight: Promise<void> | null = null;

// Every caller that finds the login expired shares one refresh request, so a rotated token is never raced.
export function refreshLoginOnce(): Promise<void> {
  if (refreshInFlight) return refreshInFlight;
  const refreshAttempt = axios
    .post(`${AXIOS_INSTANCE.defaults.baseURL}/auth/refresh`, {}, { withCredentials: true })
    .then(() => markLoginRenewed())
    .finally(() => {
      refreshInFlight = null;
    });
  refreshInFlight = refreshAttempt;
  return refreshAttempt;
}

AXIOS_INSTANCE.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const url = originalRequest?.url ?? "";
    const isAuthEndpoint = url.includes("/auth/");

    // Retry once when parallel initial requests race on a freshly rotated XSRF-TOKEN cookie.
    if (
      error.response?.status === FORBIDDEN_STATUS &&
      CSRF_REJECTION_PATTERN.test(String(error.response?.data?.message ?? "")) &&
      !originalRequest._csrfRetry
    ) {
      originalRequest._csrfRetry = true;
      return AXIOS_INSTANCE(originalRequest);
    }

    if (
      error.response?.status === 401 &&
      !isAuthEndpoint &&
      !originalRequest._retry
    ) {
      originalRequest._retry = true;

      // A real user's access token may have expired. Try rotating the refresh
      // token first, so a signed-in user is never silently converted into a guest.
      // Only fall back to guest restore when there is no real-user session.
      try {
        await refreshLoginOnce();
        return AXIOS_INSTANCE(originalRequest);
      } catch (refreshError) {
        // Only fall back to guest restore when the server rejected the real-user refresh.
        // A transient network or server error must not swap a signed-in user into a guest.
        if (!isLoginRejection(refreshError)) {
          return Promise.reject(refreshError);
        }
        const guestRestoreToken = readGuestRestoreToken();
        if (guestRestoreToken) {
          try {
            await restoreGuestSessionOnce(guestRestoreToken);
            return AXIOS_INSTANCE(originalRequest);
          } catch (restoreError) {
            if (!isGuestSeatGone(restoreError)) return Promise.reject(restoreError);
            clearGuestRestoreToken();
          }
        }

        if (!originalRequest.skipAuthRedirect && !hasGuestSessionResultsForPath(window.location.pathname)) {
          await endSession(hasPlayedAsGuest() ? LANDING_PAGE : SIGN_IN_PAGE);
        }
        return Promise.reject(error);
      }
    }

    return Promise.reject(error);
  },
);

export const customInstance = <T>(
  config: AxiosRequestConfig,
  options?: AxiosRequestConfig,
): Promise<T> => {
  return AXIOS_INSTANCE({
    ...config,
    ...options,
  }).then((response: AxiosResponse<T>) => response.data);
};
