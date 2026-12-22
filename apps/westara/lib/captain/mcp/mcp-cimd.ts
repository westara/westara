import "server-only";

import {
  type McpCimdClient,
  mcpCimdCacheTtlMs,
  parseMcpCimdClientId,
  validateMcpCimdDocument,
} from "@/lib/captain/mcp/mcp-cimd-shared";
import { logger } from "@/lib/logger";

/**
 * Fetch and cache OAuth Client ID Metadata Documents.
 *
 * Only ids that pass `parseMcpCimdClientId` are fetched (https, port 443,
 * launch host allowlist). GET without cookies or auth, no redirects, 3 s
 * timeout, 16 KiB body cap enforced while streaming, 200 + JSON only.
 * Results are cached per instance; failures are cached for 60 s. The fetch
 * carries no user data. Failure reasons go to the log only; callers show a
 * generic `invalid_client`.
 */

export const MCP_CIMD_FETCH_TIMEOUT_MS = 3000;
export const MCP_CIMD_MAX_BYTES = 16 * 1024;
export const MCP_CIMD_NEGATIVE_TTL_MS = 60 * 1000;
export const MCP_CIMD_CACHE_LIMIT = 256;
/** Uncached fetches per instance per minute (cache hits are free). */
export const MCP_CIMD_FETCHES_PER_MINUTE = 30;

type CacheEntry =
  | { ok: true; client: McpCimdClient; expiresAt: number }
  | { ok: false; reason: string; expiresAt: number };

export type McpCimdFetch = (
  input: string,
  init: RequestInit,
) => Promise<Response>;

const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<CacheEntry>>();
let fetchWindow: number[] = [];

function takeFetchSlot(nowMs: number): boolean {
  fetchWindow = fetchWindow.filter((t) => nowMs - t < 60_000);
  if (fetchWindow.length >= MCP_CIMD_FETCHES_PER_MINUTE) return false;
  fetchWindow.push(nowMs);
  return true;
}

/** Test hook: clear cache and in-flight fetches. */
export function resetMcpCimdCacheForTests(): void {
  cache.clear();
  inflight.clear();
  fetchWindow = [];
}

function remember(key: string, entry: CacheEntry): CacheEntry {
  cache.delete(key);
  cache.set(key, entry);
  while (cache.size > MCP_CIMD_CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
  return entry;
}

async function readCapped(response: Response): Promise<string | null> {
  const declared = Number(response.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > MCP_CIMD_MAX_BYTES) return null;
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MCP_CIMD_MAX_BYTES) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

function isJsonContentType(value: string | null): boolean {
  const type = (value ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  return (
    type === "application/json" ||
    /^application\/[a-z0-9.+-]+\+json$/.test(type)
  );
}

async function fetchEntry(
  clientId: string,
  host: string,
  fetchImpl: McpCimdFetch,
  now: () => number,
): Promise<CacheEntry> {
  const fail = (reason: string): CacheEntry => ({
    ok: false,
    reason,
    expiresAt: now() + MCP_CIMD_NEGATIVE_TTL_MS,
  });
  let response: Response;
  try {
    response = await fetchImpl(clientId, {
      method: "GET",
      redirect: "manual",
      credentials: "omit",
      cache: "no-store",
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(MCP_CIMD_FETCH_TIMEOUT_MS),
    });
  } catch (err) {
    const name = err instanceof Error ? err.name : "error";
    return fail(name === "TimeoutError" ? "timeout" : "network");
  }
  if (response.status !== 200) {
    await response.body?.cancel().catch(() => undefined);
    return fail(
      response.status >= 300 && response.status < 400 ? "redirect" : "status",
    );
  }
  if (!isJsonContentType(response.headers.get("content-type"))) {
    await response.body?.cancel().catch(() => undefined);
    return fail("content_type");
  }
  let text: string | null;
  try {
    text = await readCapped(response);
  } catch (err) {
    const name = err instanceof Error ? err.name : "error";
    return fail(name === "TimeoutError" ? "timeout" : "read");
  }
  if (text === null) return fail("too_large");
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    return fail("json");
  }
  const validated = validateMcpCimdDocument(clientId, host, doc);
  if (!validated.ok) return fail(validated.reason);
  return {
    ok: true,
    client: validated.client,
    expiresAt: now() + mcpCimdCacheTtlMs(response.headers.get("cache-control")),
  };
}

export type McpCimdResolution =
  | { ok: true; client: McpCimdClient }
  | { ok: false; reason: string };

/**
 * Resolve a URL client id to its validated metadata.
 *
 * Concurrent calls for the same id share one fetch.
 */
export async function resolveMcpCimdClient(
  rawClientId: string,
  options: { fetchImpl?: McpCimdFetch; now?: () => number } = {},
): Promise<McpCimdResolution> {
  const parsed = parseMcpCimdClientId(rawClientId);
  if (!parsed.ok) {
    logger.warn("mcp.cimd.client_id_rejected", { reason: parsed.reason });
    return { ok: false, reason: parsed.reason };
  }
  const now = options.now ?? Date.now;
  const fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
  const key = parsed.clientId;

  const cached = cache.get(key);
  if (cached && cached.expiresAt > now()) {
    return cached.ok
      ? { ok: true, client: cached.client }
      : { ok: false, reason: cached.reason };
  }

  let pending = inflight.get(key);
  if (!pending) {
    if (!takeFetchSlot(now())) {
      logger.warn("mcp.cimd.rate_limited", { host: parsed.host });
      return { ok: false, reason: "rate_limited" };
    }
    pending = fetchEntry(key, parsed.host, fetchImpl, now)
      .then((entry) => remember(key, entry))
      .finally(() => inflight.delete(key));
    inflight.set(key, pending);
  }
  const entry = await pending;
  if (!entry.ok) {
    logger.warn("mcp.cimd.document_rejected", {
      host: parsed.host,
      reason: entry.reason,
    });
    return { ok: false, reason: entry.reason };
  }
  return { ok: true, client: entry.client };
}
