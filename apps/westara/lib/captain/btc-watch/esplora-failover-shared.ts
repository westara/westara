/**
 * Platform Esplora host order. One forward pass per sync — the active host
 * only moves forward. Captain custom indexers stay single-host.
 */

import { parseBtcEsploraBaseUrl } from "@/lib/captain/btc-watch/btc-watch-indexer-url-shared";
import {
  isEsploraBalanceBusyError,
  isEsploraTransportCause,
} from "@/lib/captain/btc-watch/esplora-balance-busy-shared";
import {
  PLATFORM_ESPLORA_FAILOVER_DEFAULTS,
  XBT_PLATFORM_ESPLORA_FAILOVER_DEFAULTS,
} from "@/lib/captain/btc-watch/esplora-hosts-config";

export {
  PLATFORM_ESPLORA_FAILOVER_DEFAULTS,
  XBT_PLATFORM_ESPLORA_FAILOVER_DEFAULTS,
};

export type EsploraFailoverSwitch = {
  fromHost: string;
  toHost: string;
};

export type EsploraFailoverSession = {
  readonly hosts: readonly string[];
  /** Index of the host for the next logical get. Increases only. */
  activeIndex: number;
  /**
   * Hosts that answered the tip and then dropped the address lookup.
   * Later calls skip them. A 4xx or a bad body does not enter this set.
   */
  readonly demotedHosts: Set<string>;
};

export function esploraFailoverHostname(baseUrl: string): string {
  try {
    return new URL(baseUrl).hostname.toLowerCase().replace(/\.$/, "");
  } catch {
    return "";
  }
}

function acceptCandidate(
  raw: string,
  options: { allowHttp: boolean; allowPrivateHosts: boolean },
): { baseUrl: string; host: string } | null {
  const parsed = parseBtcEsploraBaseUrl(raw, options);
  if (!parsed.ok) return null;
  const host = esploraFailoverHostname(parsed.baseUrl);
  if (!host) return null;
  return { baseUrl: parsed.baseUrl, host };
}

/** Null when unset or blank — caller keeps the default tail. */
function splitFailoverEnv(raw: string | null | undefined): string[] | null {
  if (raw == null) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parts = trimmed
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts : null;
}

/**
 * Primary first, then the failover tail. `failoverUrlsEnv` replaces the
 * default tail when set. Invalid, credentialed, and non-public entries are
 * dropped. An env that sets nothing public leaves the primary alone (no
 * silent hop to the public defaults). Same hostname is kept once.
 * `primaryOnly` (`BTC_ESPLORA_NO_PUBLIC_FALLBACK`) drops the whole tail: a
 * down primary fails the sync instead of asking another explorer.
 */
export function buildPlatformEsploraFailoverUrls(input: {
  primary: string;
  failoverUrlsEnv?: string | null;
  defaults?: readonly string[];
  /** Operator-configured LAN / Start9 Esplora primary on sovereign/local. */
  allowPrivatePrimary?: boolean;
  /** Strict mode: no failover tail at all. */
  primaryOnly?: boolean;
}): string[] {
  const envParts = splitFailoverEnv(input.failoverUrlsEnv);
  const tail = input.primaryOnly
    ? []
    : (envParts ?? [...(input.defaults ?? PLATFORM_ESPLORA_FAILOVER_DEFAULTS)]);
  const primaryAllowHttp = input.primary
    .trim()
    .toLowerCase()
    .startsWith("http://");
  const ordered = [input.primary, ...tail];
  const seen = new Set<string>();
  const out: string[] = [];
  for (let i = 0; i < ordered.length; i++) {
    const raw = ordered[i] ?? "";
    const isPrimary = i === 0;
    const accepted = acceptCandidate(raw, {
      allowHttp: isPrimary && primaryAllowHttp,
      allowPrivateHosts: isPrimary && Boolean(input.allowPrivatePrimary),
    });
    if (!accepted || seen.has(accepted.host)) continue;
    seen.add(accepted.host);
    out.push(accepted.baseUrl);
  }
  return out;
}

export function createEsploraFailoverSession(
  hosts: readonly string[],
): EsploraFailoverSession {
  return { hosts, activeIndex: 0, demotedHosts: new Set() };
}

/**
 * True when this host already dropped an address lookup after answering.
 * The tip probe is not enough: xbt.westara.io returns a height and then
 * hangs `/address`.
 */
export function esploraHostIsDemoted(
  session: EsploraFailoverSession,
  baseUrl: string,
): boolean {
  const host = esploraFailoverHostname(baseUrl);
  return host.length > 0 && session.demotedHosts.has(host);
}

/**
 * SHA-256 platform mirrors hop on a busy host, an HTTP 4xx, or a 2xx whose
 * body will not parse. A blocked redirect, an oversized body, a bad tip, and
 * SSRF stay on the current host.
 */
export function isBitcoinEsploraFallbackError(err: unknown): boolean {
  if (isEsploraBalanceBusyError(err)) return true;
  if (!(err instanceof Error)) return false;
  if (err.message === "ESPLORA_JSON_INVALID") return true;
  const http = /^ESPLORA_HTTP_(\d{3})$/.exec(err.message);
  if (!http) return false;
  const code = Number(http[1]);
  return code >= 400 && code <= 499;
}

/**
 * BLAKE2b platform path hops on a timeout, a dropped socket, HTTP 5xx, or
 * HTTP 404. A 404 on `/address/*` is host-specific: unused addresses are
 * `200 []`, so 404 must not be read as empty and must not stay on the
 * first host. HTTP 400 (invalid address) stays terminal, as does 429. A
 * 2xx whose body will not parse stays on the current host. A reset whose
 * only signal is `cause.code` is the same hop — that code is not a
 * server answer.
 */
export function isXbtEsploraFallbackError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  if (err.message === "ESPLORA_FETCH_FAILED") return true;
  if (
    err.message === "ESPLORA_JSON_INVALID" ||
    err.message === "ESPLORA_REDIRECT_BLOCKED" ||
    err.message === "ESPLORA_RESPONSE_TOO_LARGE" ||
    err.message === "ESPLORA_TIP_INVALID" ||
    err.message === "SSRF_BLOCKED"
  ) {
    return false;
  }
  const http = /^ESPLORA_HTTP_(\d{3})$/.exec(err.message);
  if (http) {
    const code = Number(http[1]);
    if (code === 404) return true;
    return code >= 500 && code <= 599;
  }
  return isEsploraTransportCause(err);
}

/** Stamp hostname only (no URL) so later logs can name the host. */
export function attachEsploraFailoverHost(
  err: unknown,
  baseUrl: string,
): unknown {
  if (!(err instanceof Error)) return err;
  const host = esploraFailoverHostname(baseUrl);
  if (!host) return err;
  const current = (err as Error & { host?: unknown }).host;
  if (typeof current === "string" && current) return err;
  (err as Error & { host: string }).host = host;
  return err;
}

function advanceEsploraFailover(
  session: EsploraFailoverSession,
  fromBase: string,
  onSwitch?: (info: EsploraFailoverSwitch) => void,
): boolean {
  const next = session.hosts[session.activeIndex + 1];
  if (!next) return false;
  const fromHost = esploraFailoverHostname(fromBase);
  session.activeIndex += 1;
  onSwitch?.({ fromHost, toHost: esploraFailoverHostname(next) });
  return true;
}

/**
 * One logical get. A busy error advances one host and retries that same call.
 * A host already demoted for a hung address lookup is skipped before the call.
 * Hard errors throw on the current host. The last busy error is rethrown so
 * balance sync can soft-fail and history can still end INDEXER_UNRELIABLE.
 * SHA-256 passes `isBitcoinEsploraFallbackError` (busy, 4xx, invalid JSON).
 * The BLAKE2b path passes `isXbtEsploraFallbackError` so a timeout, a
 * dropped socket, HTTP 5xx, or HTTP 404 hops — and that host is skipped
 * on the next address. HTTP 400 stays on the current host.
 */
export async function runEsploraWithFailover<T>(
  session: EsploraFailoverSession,
  run: (baseUrl: string) => Promise<T>,
  onSwitch?: (info: EsploraFailoverSwitch) => void,
  isFallbackError: (err: unknown) => boolean = isEsploraBalanceBusyError,
): Promise<T> {
  if (session.hosts.length === 0) throw new Error("SSRF_BLOCKED");
  while (session.activeIndex < session.hosts.length) {
    const base = session.hosts[session.activeIndex];
    if (!base) throw new Error("SSRF_BLOCKED");
    if (esploraHostIsDemoted(session, base)) {
      if (advanceEsploraFailover(session, base, onSwitch)) continue;
      throw new Error("ESPLORA_FETCH_FAILED");
    }
    try {
      return await run(base);
    } catch (err) {
      const hosted = attachEsploraFailoverHost(err, base);
      if (!isFallbackError(hosted)) throw hosted;
      const fromHost = esploraFailoverHostname(base);
      if (fromHost && isXbtEsploraFallbackError(hosted)) {
        session.demotedHosts.add(fromHost);
      }
      if (!advanceEsploraFailover(session, base, onSwitch)) throw hosted;
    }
  }
  throw new Error("SSRF_BLOCKED");
}
