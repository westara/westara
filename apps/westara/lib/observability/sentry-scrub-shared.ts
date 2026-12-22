/**
 * Privacy scrubbing for Sentry events (client + server).
 * Aligns with logger redaction intent without importing server-only modules.
 */

import {
  isBookingPiiKey,
  redactIbanLikeTokens,
  redactTradingViewPathTokens,
} from "@/lib/observability/pii-redact-shared";

const EMAIL_IN_TEXT = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

const SENSITIVE_EXTRA_KEY =
  /pass|secret|token|authorization|cookie|email|private_key|apple_private/i;

/** Headers that carry a client address or credentials. */
const SENSITIVE_HEADER_KEY =
  /authorization|cookie|set-cookie|x-api-key|forwarded|x-real-ip|true-client-ip|cf-connecting-ip|fly-client-ip|x-client-ip|fastly-client-ip|remote-addr|(?:^|\.)via$|(?:^|\.)ip$|ip_address|client\.address/i;

const MAX_EXTRA_DEPTH = 6;

const POSTGRES_URL_WITH_CREDS =
  /(?:postgres(?:ql)?:\/\/)([^/\s:@]+):([^@/\s]+)@/gi;

const BEARER_TOKEN = /Bearer\s+[A-Za-z0-9._~+/=-]+/gi;

const JWT_LIKE =
  /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g;

/** Mask free-text that might appear in exception messages / breadcrumbs. */
export function scrubSentryText(value: string): string {
  return redactIbanLikeTokens(
    redactTradingViewPathTokens(value)
      .replace(POSTGRES_URL_WITH_CREDS, (_m, user: string) => {
        return `postgresql://${user}:[redacted]@`;
      })
      .replace(BEARER_TOKEN, "Bearer [redacted]")
      .replace(JWT_LIKE, "[redacted-jwt]")
      .replace(EMAIL_IN_TEXT, (email) => {
        const at = email.indexOf("@");
        if (at <= 0) return "[redacted-email]";
        return `${email.slice(0, 1)}***@${email.slice(at + 1)}`;
      }),
  );
}

function scrubSentryUnknown(value: unknown, key = "", depth = 0): unknown {
  if (depth > MAX_EXTRA_DEPTH) return "[truncated]";
  if (typeof value === "string") {
    if (key && (SENSITIVE_EXTRA_KEY.test(key) || isBookingPiiKey(key))) {
      return "[redacted]";
    }
    return scrubSentryText(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => scrubSentryUnknown(item, key, depth + 1));
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] =
        SENSITIVE_EXTRA_KEY.test(k) || isBookingPiiKey(k)
          ? "[redacted]"
          : scrubSentryUnknown(v, k, depth + 1);
    }
    return out;
  }
  return value;
}

const SENSITIVE_QUERY_KEY =
  /token|email|iban|^code$|callbackurl|secret|password|signature|^state$/i;

function scrubQueryPair(key: string, value: string): string {
  return SENSITIVE_QUERY_KEY.test(key) ? "[redacted]" : scrubSentryText(value);
}

/** Redact sensitive query values (`token`, `email`, `iban`, `code`, `callbackUrl`, …). */
export function scrubSentryQueryString(query: string): string {
  if (!query) return query;
  const leading = query.startsWith("?") ? "?" : "";
  const body = leading ? query.slice(1) : query;
  return (
    leading +
    body
      .split("&")
      .map((pair) => {
        const eq = pair.indexOf("=");
        if (eq < 0) return scrubSentryText(pair);
        const rawKey = pair.slice(0, eq);
        let key = rawKey;
        try {
          key = decodeURIComponent(rawKey.replace(/\+/g, " "));
        } catch {
          // keep raw key
        }
        const value = pair.slice(eq + 1);
        return SENSITIVE_QUERY_KEY.test(key)
          ? `${rawKey}=[redacted]`
          : `${rawKey}=${scrubSentryText(value)}`;
      })
      .join("&")
  );
}

/** Scrub query + free text in absolute or relative URLs (fragment dropped). */
export function scrubSentryUrl(url: string): string {
  const withoutHash = url.split("#", 1)[0] ?? "";
  const q = withoutHash.indexOf("?");
  if (q < 0) return scrubSentryText(withoutHash);
  return (
    scrubSentryText(withoutHash.slice(0, q)) +
    scrubSentryQueryString(withoutHash.slice(q))
  );
}

function scrubSentryQueryValue(query: unknown): unknown {
  if (typeof query === "string") return scrubSentryQueryString(query);
  if (Array.isArray(query)) {
    return query.map((pair) =>
      Array.isArray(pair) && typeof pair[0] === "string"
        ? [pair[0], scrubQueryPair(pair[0], String(pair[1] ?? ""))]
        : pair,
    );
  }
  if (query && typeof query === "object") {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(query as Record<string, unknown>)) {
      out[k] = scrubQueryPair(k, String(v ?? ""));
    }
    return out;
  }
  return query;
}

type SentryBreadcrumbLike = {
  category?: string;
  message?: string;
  data?: unknown;
};

const URL_BREADCRUMB_KEYS = ["url", "from", "to"] as const;

/** Scrub one breadcrumb — navigation `from`/`to`, fetch/xhr `url`, message. */
export function scrubSentryBreadcrumb<T extends SentryBreadcrumbLike>(
  crumb: T,
): T {
  const next = { ...crumb };
  if (typeof next.message === "string") {
    next.message = scrubSentryText(next.message);
  }
  if (next.data && typeof next.data === "object" && !Array.isArray(next.data)) {
    const data = { ...(next.data as Record<string, unknown>) };
    for (const key of URL_BREADCRUMB_KEYS) {
      const value = data[key];
      if (typeof value === "string") data[key] = scrubSentryUrl(value);
    }
    next.data = scrubSentryUnknown(data, "data");
  } else if (next.data !== undefined) {
    next.data = scrubSentryUnknown(next.data, "data");
  }
  return next;
}

/** Best-effort scrub of a Sentry event-like object (duck-typed for SDK versions). */
export function scrubSentryEvent<T extends Record<string, unknown>>(
  event: T,
): T {
  const next = { ...event } as T & {
    message?: string;
    exception?: {
      values?: Array<{ value?: string; type?: string }>;
    };
    transaction?: string;
    request?: {
      url?: string;
      query_string?: unknown;
      headers?: Record<string, string>;
      cookies?: unknown;
      data?: unknown;
    };
    tags?: Record<string, unknown>;
    user?: {
      email?: string;
      ip_address?: string;
      username?: string;
      id?: string;
    };
    breadcrumbs?: { values?: SentryBreadcrumbLike[] };
    extra?: Record<string, unknown>;
    contexts?: { trace?: { data?: unknown } & Record<string, unknown> };
  };

  if (typeof next.message === "string") {
    next.message = scrubSentryText(next.message);
  }

  if (typeof next.transaction === "string") {
    next.transaction = scrubSentryUrl(next.transaction);
  }

  const values = next.exception?.values;
  if (Array.isArray(values)) {
    next.exception = {
      ...next.exception,
      values: values.map((v) =>
        typeof v?.value === "string"
          ? { ...v, value: scrubSentryText(v.value) }
          : v,
      ),
    };
  }

  if (next.user) {
    // Drop email / IP / username; keep id only when present
    if (typeof next.user.id === "string" && next.user.id.length > 0) {
      next.user = { id: next.user.id };
    } else {
      delete next.user;
    }
  }

  if (next.request) {
    const {
      data: _body,
      // SDK 11 can attach bodies and server env (REMOTE_ADDR) beside `data`.
      body: _altBody,
      env: _env,
      ...request
    } = next.request as typeof next.request & {
      body?: unknown;
      env?: unknown;
    };
    const headers = request.headers;
    let scrubbedHeaders: Record<string, string> | undefined;
    if (headers && typeof headers === "object") {
      scrubbedHeaders = {};
      for (const [k, v] of Object.entries(headers)) {
        if (SENSITIVE_HEADER_KEY.test(k)) {
          scrubbedHeaders[k] = "[redacted]";
        } else if (typeof v === "string") {
          scrubbedHeaders[k] = /^referer$/i.test(k)
            ? scrubSentryUrl(v)
            : scrubSentryText(v);
        } else {
          scrubbedHeaders[k] = String(v);
        }
      }
    }
    next.request = {
      ...request,
      ...(scrubbedHeaders ? { headers: scrubbedHeaders } : {}),
      ...(typeof request.url === "string"
        ? { url: scrubSentryUrl(request.url) }
        : {}),
      ...(request.query_string !== undefined
        ? { query_string: scrubSentryQueryValue(request.query_string) }
        : {}),
      cookies: undefined,
    };
  }

  if (next.tags && typeof next.tags === "object") {
    const tags: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(next.tags)) {
      tags[k] =
        typeof v !== "string"
          ? v
          : /url/i.test(k)
            ? scrubSentryUrl(v)
            : scrubSentryText(v);
    }
    next.tags = tags;
  }

  if (next.extra && typeof next.extra === "object") {
    next.extra = scrubSentryUnknown(next.extra, "extra") as Record<
      string,
      unknown
    >;
  }

  // SDK 11 puts the root span attributes (`url.path`, `http.target`) here.
  const traceData = next.contexts?.trace?.data;
  if (traceData && typeof traceData === "object" && next.contexts?.trace) {
    next.contexts = {
      ...next.contexts,
      trace: {
        ...next.contexts.trace,
        data: scrubSentryUnknown(traceData, "data"),
      },
    };
  }

  const crumbs = next.breadcrumbs?.values;
  if (Array.isArray(crumbs)) {
    next.breadcrumbs = {
      ...next.breadcrumbs,
      values: crumbs.map((crumb) => scrubSentryBreadcrumb(crumb)),
    };
  }

  return next as T;
}

/**
 * Span attribute keys whose values are dropped entirely (IP, secrets, prompts).
 * `db.query.text` is not in this list — it is always collected in SDK 11 and
 * is passed through `scrubSentryText` instead.
 */
const SPAN_DROP_VALUE_KEY =
  /pass|secret|token|authorization|cookie|email|private_key|apple_private|ip_address|client\.address|(?:^|\.)ip$|forwarded|x-real-ip|true-client-ip|cf-connecting-ip|fly-client-ip|x-client-ip|fastly-client-ip|remote-addr|gen_ai\.|graphql\.(?:document|variables)|(?:request|response)\.body/i;

const SPAN_URL_KEY =
  /^(?:url\.(?:full|query|original)|http\.(?:url|target|query)|sentry\.description)$/i;

function scrubSpanAttributeValue(
  key: string,
  value: unknown,
  depth = 0,
): unknown {
  if (SPAN_DROP_VALUE_KEY.test(key)) return "[redacted]";
  if (depth > MAX_EXTRA_DEPTH) return "[truncated]";
  if (typeof value === "string") {
    if (/^(?:url|http)\.query$/i.test(key))
      return scrubSentryQueryString(value);
    return SPAN_URL_KEY.test(key)
      ? scrubSentryUrl(value)
      : scrubSentryText(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => scrubSpanAttributeValue(key, item, depth + 1));
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [childKey, child] of Object.entries(
      value as Record<string, unknown>,
    )) {
      out[childKey] = scrubSpanAttributeValue(childKey, child, depth + 1);
    }
    return out;
  }
  return value;
}

function scrubSpanAttributeBag(
  value: unknown,
): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return undefined;
  const out: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    out[key] = scrubSpanAttributeValue(key, child);
  }
  return out;
}

/**
 * Span names are often the request URL. A query string goes through the URL
 * scrubber so `token`, `email`, and `iban` are dropped. Plain names stay on
 * the free-text scrubber.
 */
function scrubSpanName(value: string): string {
  return value.includes("?") ? scrubSentryUrl(value) : scrubSentryText(value);
}

/**
 * Scrub a streamed span (`beforeSendSpan`) or a static span (`name`/`attributes`
 * or legacy `description`/`data`). Always returns the span — SDK 11 does not
 * allow `beforeSendSpan` to drop one.
 */
export function scrubSentrySpan<T extends Record<string, unknown>>(span: T): T {
  const next = { ...span } as T & {
    name?: string;
    description?: string;
    attributes?: Record<string, unknown>;
    data?: Record<string, unknown>;
  };
  if (typeof next.name === "string") {
    next.name = scrubSpanName(next.name);
  }
  if (typeof next.description === "string") {
    next.description = scrubSpanName(next.description);
  }
  const attributes = scrubSpanAttributeBag(next.attributes);
  if (attributes) next.attributes = attributes;
  const data = scrubSpanAttributeBag(next.data);
  if (data) next.data = data;
  return next;
}
