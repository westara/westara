/**
 * Shared Sentry.init option bag for client / server / edge config files.
 * Privacy-first: no session replay; no IP; scrub events and streamed spans.
 *
 * SDK 11 removed `sendDefaultPii` (the runtime ignores the key). The v11
 * default `dataCollection` collects user info, cookies, bodies, and AI
 * payloads. This bag sets the v10-restrictive baseline explicitly and still
 * passes `sendDefaultPii: false` so every init call states the policy.
 */

import type { DataCollection } from "@sentry/core";

import type { SentryReportContext } from "@/lib/observability/sentry-options-shared";
import {
  resolveSentryDist,
  resolveSentryDsn,
  resolveSentryEnvironment,
  resolveSentryGitShaTag,
  resolveSentryRelease,
  resolveSentryTracesSampleRate,
  withLocalRequestEnvironment,
} from "@/lib/observability/sentry-options-shared";
import {
  scrubSentryBreadcrumb,
  scrubSentryEvent,
  scrubSentrySpan,
} from "@/lib/observability/sentry-scrub-shared";

/**
 * Header / query denylist on top of the SDK's built-in credential denylist.
 * Partial, case-insensitive key match (`-ip` hits `x-real-ip`, `cf-connecting-ip`).
 */
const NETWORK_IDENTITY_DENY = [
  "forwarded",
  "-ip",
  "remote-",
  "via",
  "-user",
  "cookie",
] as const;

/**
 * v10 with `sendDefaultPii: false`, plus v11 categories that default on
 * (`mcp`, `queues`) and local stack variables. Omitted keys would fall back
 * to the permissive v11 defaults, so this object must set every field.
 */
export const captainSentryDataCollection = {
  userInfo: false,
  cookies: false,
  httpHeaders: {
    request: { deny: [...NETWORK_IDENTITY_DENY] },
    response: { deny: [...NETWORK_IDENTITY_DENY] },
  },
  httpBodies: [],
  urlQueryParams: {
    deny: [
      "forwarded",
      "-ip",
      "remote-",
      "via",
      "-user",
      "token",
      "email",
      "iban",
      "code",
      "callbackUrl",
      "secret",
      "password",
      "signature",
      "state",
    ],
  },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  graphQL: { document: false, variables: false },
  stackFrameVariables: false,
  frameContextLines: 5,
} satisfies Required<DataCollection>;

/** Duck-typed init bag — cast at `Sentry.init(...)` call sites (SDK Event generics). */
export type CaptainSentryInitOptions = {
  dsn: string;
  environment: string;
  release: string;
  dist?: string;
  /** Every event carries `git_sha` (same value as `dist`) when the build knows it. */
  initialScope: { tags: Record<string, string> };
  tracesSampleRate: number;
  /** Removed in SDK 11. Kept explicit; collection is `dataCollection`. */
  sendDefaultPii: false;
  /** Server-only. Default integration no-ops unless this is true. */
  includeLocalVariables: false;
  /** Streamed spans. Unwrapped `beforeSendSpan` only runs in this mode. */
  traceLifecycle: "stream";
  dataCollection: typeof captainSentryDataCollection;
  ignoreErrors: (string | RegExp)[];
  beforeSend: (
    event: Record<string, unknown>,
  ) => Record<string, unknown> | null;
  /** Stream mode (default). Scrubs span name and attributes. */
  beforeSendSpan: (span: Record<string, unknown>) => Record<string, unknown>;
  /**
   * Only runs when `traceLifecycle` is `static`. SDK 11 ignores it in stream
   * mode. Kept so a static opt-in still scrubs transaction events.
   */
  beforeSendTransaction: (
    event: Record<string, unknown>,
  ) => Record<string, unknown> | null;
  beforeBreadcrumb: (
    breadcrumb: Record<string, unknown>,
  ) => Record<string, unknown> | null;
};

/** Options passed to Sentry.init when a DSN is configured. */
export function buildSentryInitOptions(): CaptainSentryInitOptions | null {
  const dsn = resolveSentryDsn();
  if (!dsn) return null;
  const dist = resolveSentryDist();

  return {
    dsn,
    environment: resolveSentryEnvironment(),
    release: resolveSentryRelease(),
    ...(dist ? { dist } : {}),
    initialScope: { tags: resolveSentryGitShaTag() },
    tracesSampleRate: resolveSentryTracesSampleRate(),
    // v1: do not send cookies / IP. SDK 11 ignores this key; dataCollection is the gate.
    sendDefaultPii: false,
    includeLocalVariables: false,
    traceLifecycle: "stream",
    dataCollection: captainSentryDataCollection,
    ignoreErrors: [
      // Browser extension / network noise
      "ResizeObserver loop",
      "Non-Error promise rejection captured",
      /^Load failed$/i,
      /^Failed to fetch$/i,
      /^NetworkError/i,
      /^AbortError/i,
      // Neon pooler WebSocket blips (also classified in pool-config-shared)
      /server conn crashed/i,
      // Client navigated away while a stream was still writing (JAVASCRIPT-NEXTJS-3).
      /destination stream closed early/i,
      // Next.js dev invariant on /bridge; already accepted as localhost noise.
      /client reference manifest for route/i,
    ],
    beforeSend(event) {
      return scrubSentryEvent(withLocalRequestEnvironment(event));
    },
    beforeSendSpan(span) {
      return scrubSentrySpan(span);
    },
    beforeSendTransaction(event) {
      return scrubSentryEvent(withLocalRequestEnvironment(event));
    },
    beforeBreadcrumb(breadcrumb) {
      return scrubSentryBreadcrumb(breadcrumb);
    },
  };
}

export type { SentryReportContext };
