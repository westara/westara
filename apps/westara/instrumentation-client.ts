import * as Sentry from "@sentry/nextjs";

import { buildSentryInitOptions } from "@/lib/observability/sentry-init-shared";

const options = buildSentryInitOptions();
if (options) {
  // Client-only: prefer public DSN; buildSentryInitOptions already resolves both.
  Sentry.init({
    ...options,
    sendDefaultPii: false,
  } as unknown as Parameters<typeof Sentry.init>[0]);
}

/** Instrument App Router navigations when tracing is enabled. */
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
