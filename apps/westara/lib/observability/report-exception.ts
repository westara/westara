/**
 * Sole app entry for reporting to Sentry.
 * No-ops when DSN is unset. Prefer this over importing @sentry/nextjs in domain code.
 */

import * as Sentry from "@sentry/nextjs";

import {
  isSentryEnabled,
  type SentryReportContext,
} from "@/lib/observability/sentry-options-shared";

function applyReportContext(
  scope: {
    setTag: (key: string, value: string) => void;
    setExtra: (key: string, value: unknown) => void;
    setUser: (user: { id: string }) => void;
  },
  context: SentryReportContext | undefined,
): void {
  if (!context) return;
  if (context.requestId) {
    scope.setTag("requestId", context.requestId);
    scope.setExtra("requestId", context.requestId);
  }
  if (context.route) {
    scope.setTag("route", context.route);
    scope.setExtra("route", context.route);
  }
  if (context.userId) {
    scope.setUser({ id: context.userId });
  }
  if (context.tags) {
    for (const [key, value] of Object.entries(context.tags)) {
      scope.setTag(key, value);
    }
  }
  if (context.extras) {
    for (const [key, value] of Object.entries(context.extras)) {
      scope.setExtra(key, value);
    }
  }
}

export function reportException(
  error: unknown,
  context?: SentryReportContext,
): void {
  if (!isSentryEnabled()) return;

  Sentry.withScope((scope) => {
    applyReportContext(scope, context);
    Sentry.captureException(error);
  });
}

export function reportWarning(
  message: string,
  context?: SentryReportContext,
): void {
  if (!isSentryEnabled()) return;

  Sentry.withScope((scope) => {
    applyReportContext(scope, context);
    Sentry.captureMessage(message, "warning");
  });
}
