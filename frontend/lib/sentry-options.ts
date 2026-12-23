import type { Breadcrumb } from "@sentry/nextjs";

import { redactStrings, redactTokens } from "@/lib/sensitive-url";

const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const REDACTED_EMAIL = "[redacted email]";
// These categories copy element labels and console arguments, which can carry names and chat text.
const DROPPED_BREADCRUMB_PREFIXES = ["ui.", "console"];
// Errors are all sent. Performance traces are not.
const TRACES_SAMPLE_RATE = 0;

function redactEmails<Payload>(payload: Payload): Payload {
  return redactStrings(payload, (text) => text.replace(EMAIL_PATTERN, REDACTED_EMAIL));
}

export function scrubTelemetry<Payload>(payload: Payload): Payload {
  return redactEmails(redactTokens(payload));
}

export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb | null {
  const isDropped = DROPPED_BREADCRUMB_PREFIXES.some((prefix) => breadcrumb.category?.startsWith(prefix));
  return isDropped ? null : scrubTelemetry(breadcrumb);
}

/** Options shared by the browser and server error reporting. */
export function sentryOptions(dsn: string) {
  return {
    dsn,
    environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
    release: process.env.NEXT_PUBLIC_SENTRY_RELEASE || undefined,
    tracesSampleRate: TRACES_SAMPLE_RATE,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
      genAI: { inputs: false, outputs: false },
      databaseQueryData: false,
    },
    beforeSend: <Event>(event: Event) => scrubTelemetry(event),
    beforeBreadcrumb: scrubBreadcrumb,
    beforeSendSpan: <Span>(span: Span) => scrubTelemetry(span),
  };
}
