import * as Sentry from "@sentry/nextjs";

import {
  AUDIO_SHARE_OUTCOME_MESSAGE,
  registerAudioShareOutcomeRecorder,
  type AudioShareOutcome,
} from "@/lib/audio-share-outcome";
import { sentryOptions } from "@/lib/sentry-options";
import { onServerOutage } from "@/lib/server-wake";

const SHARE_BREADCRUMB_CATEGORY = "audio.share";

const OUTAGE_MESSAGE = "The server does not answer";
const ISO_DATE_LENGTH = "2026-01-01".length;

const sentryDsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

// The DSN is absent in local development, and initialising with an empty DSN would
// report to nothing.
if (sentryDsn) {
  Sentry.init(sentryOptions(sentryDsn));

  // One issue for each day, because Sentry sends an email for a new issue only.
  onServerOutage(() => {
    const day = new Date().toISOString().slice(0, ISO_DATE_LENGTH);
    Sentry.captureMessage(OUTAGE_MESSAGE, { level: "fatal", fingerprint: [OUTAGE_MESSAGE, day] });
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
