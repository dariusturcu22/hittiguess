import * as Sentry from "@sentry/nextjs";

import {
  AUDIO_SHARE_OUTCOME_MESSAGE,
  registerAudioShareOutcomeRecorder,
  type AudioShareOutcome,
} from "@/lib/audio-share-outcome";
import { redactTokens } from "@/lib/sensitive-url";

const SHARE_BREADCRUMB_CATEGORY = "audio.share";

const sentryDsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

// The DSN is absent in local development, and initialising with an empty DSN would
// report to nothing.
if (sentryDsn) {
  Sentry.init({
    dsn: sentryDsn,
    environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
    beforeSend: (event) => redactTokens(event),
    beforeBreadcrumb: (breadcrumb) => redactTokens(breadcrumb),
    beforeSendSpan: (span) => redactTokens(span),
  });

  registerAudioShareOutcomeRecorder((outcome: AudioShareOutcome) => {
    Sentry.addBreadcrumb({
      category: SHARE_BREADCRUMB_CATEGORY,
      message: AUDIO_SHARE_OUTCOME_MESSAGE,
      level: "info",
      data: { ...outcome },
    });
  });
}
