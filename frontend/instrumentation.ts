import * as Sentry from "@sentry/nextjs";

import { sentryOptions } from "@/lib/sentry-options";

export function register() {
  const sentryDsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
  if (sentryDsn) {
    Sentry.init(sentryOptions(sentryDsn));
  }
}

export const onRequestError = Sentry.captureRequestError;
