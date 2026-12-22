import "server-only";

import {
  type OpenFigiId,
  type OpenFigiListing,
  type OpenFigiRow,
  openFigiCacheKey,
  pickOpenFigiListing,
} from "@/lib/captain/pricing/openfigi-shared";

/**
 * Keyless OpenFIGI v3 mapping (mapping only, no prices). Keyless limits:
 * 25 requests/min, 10 jobs/request. No API key is read or sent.
 */
const OPENFIGI_URL = "https://api.openfigi.com/v3/mapping";
const MAX_JOBS_PER_REQUEST = 10;
const MAX_REQUESTS_PER_MINUTE = 25;
const FETCH_TIMEOUT_MS = 8_000;
const MAX_RETRY_WAIT_MS = 5_000;
const HIT_TTL_MS = 24 * 60 * 60_000;
const MISS_TTL_MS = 60 * 60_000;
const FAILURE_TTL_MS = 2 * 60_000;

type CacheEntry = { listing: OpenFigiListing | null; expiresAt: number };

const cache = new Map<string, CacheEntry>();
let requestTimes: number[] = [];

export type OpenFigiDeps = {
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
};

export function resetOpenFigiStateForTests(): void {
  cache.clear();
  requestTimes = [];
}

type Job = OpenFigiId & { includeUnlistedEquities?: boolean };
type JobResult = { data?: OpenFigiRow[]; warning?: string; error?: string };

function retryAfterMs(res: Response): number {
  const seconds = Number(res.headers.get("retry-after"));
  const ms = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 2_000;
  return Math.min(ms, MAX_RETRY_WAIT_MS);
}

/** One HTTP request (≤10 jobs). Returns null on rate limit / failure. */
async function postJobs(
  jobs: Job[],
  deps: Required<OpenFigiDeps>,
): Promise<JobResult[] | null> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const now = deps.now();
    requestTimes = requestTimes.filter((t) => now - t < 60_000);
    if (requestTimes.length >= MAX_REQUESTS_PER_MINUTE) return null;
    requestTimes.push(now);

    let res: Response;
    try {
      res = await deps.fetchImpl(OPENFIGI_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(jobs),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        cache: "no-store",
      });
    } catch {
      return null;
    }
    if (res.status === 429) {
      // One bounded wait, then a single retry; never a tight loop.
      if (attempt === 0) {
        await deps.sleep(retryAfterMs(res));
        continue;
      }
      return null;
    }
    if (!res.ok) return null;
    try {
      const body = (await res.json()) as JobResult[];
      return Array.isArray(body) && body.length === jobs.length ? body : null;
    } catch {
      return null;
    }
  }
  return null;
}

async function runBatches(
  jobs: Job[],
  deps: Required<OpenFigiDeps>,
): Promise<Array<JobResult | null>> {
  const out: Array<JobResult | null> = [];
  let failed = false;
  for (let i = 0; i < jobs.length; i += MAX_JOBS_PER_REQUEST) {
    const chunk = jobs.slice(i, i + MAX_JOBS_PER_REQUEST);
    const res = failed ? null : await postJobs(chunk, deps);
    if (!res) failed = true;
    for (let j = 0; j < chunk.length; j += 1) out.push(res?.[j] ?? null);
  }
  return out;
}

/**
 * Map identifiers to one listing each. Cached (hits 24h, misses 1h, failures
 * 2 min). Excludes unlisted equities first; retries with
 * `includeUnlistedEquities: true` only for ids whose first map was empty.
 */
export async function lookupOpenFigiListings(
  ids: ReadonlyArray<OpenFigiId>,
  overrides: OpenFigiDeps = {},
): Promise<Map<string, OpenFigiListing | null>> {
  const deps: Required<OpenFigiDeps> = {
    fetchImpl: overrides.fetchImpl ?? fetch,
    sleep: overrides.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))),
    now: overrides.now ?? Date.now,
  };
  const result = new Map<string, OpenFigiListing | null>();
  const pending = new Map<string, OpenFigiId>();
  const now = deps.now();

  for (const id of ids) {
    const key = openFigiCacheKey(id);
    const hit = cache.get(key);
    if (hit && hit.expiresAt > now) result.set(key, hit.listing);
    else if (!result.has(key)) pending.set(key, id);
  }
  if (pending.size === 0) return result;

  const entries = [...pending.entries()];
  const first = await runBatches(
    entries.map(([, id]) => ({ ...id })),
    deps,
  );

  const retry: Array<[string, OpenFigiId]> = [];
  const failedKeys = new Set<string>();
  const listings = new Map<string, OpenFigiListing | null>();
  entries.forEach(([key, id], i) => {
    const r = first[i];
    if (!r) {
      failedKeys.add(key);
      return;
    }
    const listing = pickOpenFigiListing(r.data ?? []);
    if (listing) listings.set(key, listing);
    else retry.push([key, id]);
  });

  if (retry.length > 0) {
    const second = await runBatches(
      retry.map(([, id]) => ({ ...id, includeUnlistedEquities: true })),
      deps,
    );
    retry.forEach(([key], i) => {
      const r = second[i];
      if (!r) failedKeys.add(key);
      else listings.set(key, pickOpenFigiListing(r.data ?? []));
    });
  }

  const stamp = deps.now();
  for (const [key] of entries) {
    if (failedKeys.has(key)) {
      cache.set(key, { listing: null, expiresAt: stamp + FAILURE_TTL_MS });
      result.set(key, null);
      continue;
    }
    const listing = listings.get(key) ?? null;
    cache.set(key, {
      listing,
      expiresAt: stamp + (listing ? HIT_TTL_MS : MISS_TTL_MS),
    });
    result.set(key, listing);
  }
  return result;
}

/** ISIN first, then WKN; first id that maps wins. */
export async function resolveOpenFigiListing(
  input: { isin?: string | null; wkn?: string | null },
  overrides?: OpenFigiDeps,
): Promise<OpenFigiListing | null> {
  const ids: OpenFigiId[] = [];
  const isin = input.isin?.trim().toUpperCase();
  const wkn = input.wkn?.trim().toUpperCase();
  if (isin && /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(isin)) {
    ids.push({ idType: "ID_ISIN", idValue: isin });
  }
  if (wkn && /^[A-Z0-9]{6}$/.test(wkn)) {
    ids.push({ idType: "ID_WERTPAPIER", idValue: wkn });
  }
  if (ids.length === 0) return null;
  const mapped = await lookupOpenFigiListings(ids, overrides);
  for (const id of ids) {
    const hit = mapped.get(openFigiCacheKey(id));
    if (hit) return hit;
  }
  return null;
}
