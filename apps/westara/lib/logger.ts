/**
 * Minimal structured logger.
 *
 * Emits one JSON line per event so logs are greppable and ingestible by Vercel
 * log drains. Sensitive fields (passwords, tokens, secrets, hashes, booking
 * PII) are redacted and email addresses are masked before anything is written.
 *
 * Kept free of `server-only` and Node-only imports so it can run in the edge
 * runtime (proxy/middleware) and be unit-tested directly.
 */

import {
  isBookingPiiKey,
  redactIbanLikeTokens,
  redactTradingViewPathTokens,
} from "@/lib/observability/pii-redact-shared";

type LogLevel = "debug" | "info" | "warn" | "error";

type LogMeta = Record<string, unknown>;

/** Keys whose values are always replaced with `[redacted]` (case-insensitive). */
const SENSITIVE_KEY_PATTERN =
  /pass|secret|token|authorization|cookie|hash|credential|apikey|api_key|userkey|user_key|x-api-key|x-user-key|private|connectionstring|connection_string|database_url|databaseurl/i;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Postgres URLs with userinfo — strip credentials if they appear in free text. */
const POSTGRES_URL_WITH_CREDS =
  /(?:postgres(?:ql)?:\/\/)([^/\s:@]+):([^@/\s]+)@/gi;

const REDACTED = "[redacted]";
const MAX_DEPTH = 6;

function maskEmail(value: string): string {
  const at = value.indexOf("@");
  if (at <= 0) return value;
  const local = value.slice(0, at);
  const domain = value.slice(at + 1);
  const head = local.slice(0, 1);
  return `${head}***@${domain}`;
}

function redactPostgresUrls(value: string): string {
  return value.replace(
    POSTGRES_URL_WITH_CREDS,
    (_match, user: string) => `postgresql://${user}:[redacted]@`,
  );
}

function redactFreeText(value: string): string {
  return redactIbanLikeTokens(
    redactTradingViewPathTokens(redactPostgresUrls(value)),
  );
}

function redact(value: unknown, key = "", depth = 0): unknown {
  if (depth > MAX_DEPTH) return "[truncated]";

  if (typeof value === "string") {
    if (key && (SENSITIVE_KEY_PATTERN.test(key) || isBookingPiiKey(key))) {
      return REDACTED;
    }
    if (key.toLowerCase() === "email" || EMAIL_PATTERN.test(value)) {
      return maskEmail(value);
    }
    return redactFreeText(value);
  }

  if (Array.isArray(value)) {
    return value.map((item) => redact(item, key, depth + 1));
  }

  if (value && typeof value === "object") {
    if (value instanceof Error) {
      const out: LogMeta = {
        name: value.name,
        message: redactFreeText(value.message),
      };
      // Drizzle keeps the driver failure on `cause`. One level is enough
      // to see a dropped Neon socket behind "Failed query: begin".
      if (value.cause instanceof Error && depth < 3) {
        out.cause = redact(value.cause, key, depth + 1);
      }
      return out;
    }
    const out: LogMeta = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] =
        SENSITIVE_KEY_PATTERN.test(k) || isBookingPiiKey(k)
          ? REDACTED
          : redact(v, k, depth + 1);
    }
    return out;
  }

  return value;
}

function emit(level: LogLevel, event: string, meta?: LogMeta): void {
  if (level === "debug" && process.env.NODE_ENV === "production") return;

  const record: LogMeta = {
    level,
    event,
    time: new Date().toISOString(),
  };

  if (meta) {
    const safe = redact(meta) as LogMeta;
    for (const [k, v] of Object.entries(safe)) {
      if (k !== "level" && k !== "event" && k !== "time") record[k] = v;
    }
  }

  const line = JSON.stringify(record);

  switch (level) {
    case "error":
      console.error(line);
      break;
    case "warn":
      console.warn(line);
      break;
    case "debug":
      console.debug(line);
      break;
    default:
      console.info(line);
  }
}

export const logger = {
  debug: (event: string, meta?: LogMeta) => emit("debug", event, meta),
  info: (event: string, meta?: LogMeta) => emit("info", event, meta),
  warn: (event: string, meta?: LogMeta) => emit("warn", event, meta),
  error: (event: string, meta?: LogMeta) => emit("error", event, meta),
};

/** Exposed for tests and callers that need to mask an email outside a log call. */
export { maskEmail };
