/**
 * Best-effort client IP extraction from proxy headers.
 *
 * Works with both a `Headers` instance (App Router route handlers) and the
 * plain header object NextAuth passes to `authorize`. Returns `null` when no
 * forwarded IP is present so callers can fall back to a non-IP throttle key.
 *
 * `x-vercel-forwarded-for` is only trusted on Vercel (`VERCEL` env set), where
 * the edge overwrites it; elsewhere any client could set it.
 */

type HeaderSource =
  | Headers
  | Record<string, string | string[] | undefined>
  | undefined
  | null;

function readHeader(headers: HeaderSource, name: string): string | null {
  if (!headers) return null;

  if (headers instanceof Headers) {
    return headers.get(name);
  }

  const direct = headers[name] ?? headers[name.toLowerCase()];
  if (Array.isArray(direct)) return direct[0] ?? null;
  return direct ?? null;
}

function isRunningOnVercel(): boolean {
  return Boolean(process.env.VERCEL);
}

export function getClientIp(headers: HeaderSource): string | null {
  const vercel = isRunningOnVercel()
    ? readHeader(headers, "x-vercel-forwarded-for")
    : null;
  if (vercel) {
    const first = vercel.split(",")[0]?.trim();
    if (first) return first;
  }

  const realIp = readHeader(headers, "x-real-ip");
  if (realIp) return realIp.trim();

  const forwarded = readHeader(headers, "x-forwarded-for");
  if (forwarded) {
    const parts = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    const last = parts[parts.length - 1];
    if (last) return last;
  }

  return null;
}
