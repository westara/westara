import * as Sentry from "@sentry/nextjs";

import { assertPreviewDatabaseNotProduction } from "./lib/db/preview-database-guard-shared";

export async function register() {
  assertPreviewDatabaseNotProduction();

  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./sentry.server.config");
  }

  if (process.env.NEXT_RUNTIME === "edge") {
    await import("./sentry.edge.config");
  }
}

/** Capture errors from Server Components, proxy, and route handlers. */
export const onRequestError = Sentry.captureRequestError;
