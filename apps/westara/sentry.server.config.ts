import * as Sentry from "@sentry/nextjs";

import { buildSentryInitOptions } from "@/lib/observability/sentry-init-shared";

const options = buildSentryInitOptions();
if (options) {
  Sentry.init({
    ...options,
    sendDefaultPii: false,
  } as unknown as Parameters<typeof Sentry.init>[0]);
}
