import axios, { AxiosRequestConfig, AxiosResponse } from "axios";

declare module "axios" {
  interface AxiosRequestConfig {
    skipAuthRedirect?: boolean;
  }
}

const FORBIDDEN_STATUS = 403;
const CSRF_REJECTION_PATTERN = /CSRF token/i;

export const AXIOS_INSTANCE = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080",
  withCredentials: true,
});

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

let isRefreshing = false;
let failedQueue: Array<{
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
}> = [];

const processQueue = (error: unknown) => {
  failedQueue.forEach((p) => (error ? p.reject(error) : p.resolve(null)));
  failedQueue = [];
};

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
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        }).then(() => AXIOS_INSTANCE(originalRequest));
      }
      originalRequest._retry = true;
      isRefreshing = true;

      try {
        await axios.post(
          `${AXIOS_INSTANCE.defaults.baseURL}/auth/refresh`,
          {},
          { withCredentials: true },
        );

        processQueue(null);
        return AXIOS_INSTANCE(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError);
        // Outside React, use a hard redirect to clear memory on expiry; public probes opt out via skipAuthRedirect.
        if (!originalRequest.skipAuthRedirect) {
          // eslint-disable-next-line @next/next/no-location-assign-relative-destination
          window.location.href = "/login";
        }
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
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
