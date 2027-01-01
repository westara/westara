/**
 * Public Esplora fallback hosts. One list per chain.
 * Blank or all-invalid env keeps the code defaults.
 * Bitcoin XBT never accepts a SHA-256 explorer hostname from the Bitcoin list.
 */

import { parseBtcEsploraBaseUrl } from "@/lib/captain/btc-watch/btc-watch-indexer-url-shared";

/**
 * Public tail after the Ops / `BTC_ESPLORA_URL` primary.
 * mempool.emzy.de is the extra mirror: public hostname, Esplora SSRF parser
 * accepts it, and a tip probe returned a block height. mempool.bitcoin-21.org
 * probed clean too; one extra host keeps the pass short.
 */
export const PLATFORM_ESPLORA_FAILOVER_DEFAULTS = [
  "https://mempool.space/api",
  "https://blockstream.info/api",
  "https://mempool.emzy.de/api",
] as const;

/**
 * BLAKE2b tail after the Ops / `XBT_ESPLORA_URL` primary (default
 * xbt.westara.io). Same Bitcoin XBT chain. Not a SHA-256 mirror list.
 */
export const XBT_PLATFORM_ESPLORA_FAILOVER_DEFAULTS = [
  "https://mempool.guide/api",
  "https://mempool.kilombino.com/api",
] as const;

export const ESPLORA_FALLBACK_HOSTS_ENV = "ESPLORA_FALLBACK_HOSTS";
export const XBT_ESPLORA_FALLBACK_HOSTS_ENV = "XBT_ESPLORA_FALLBACK_HOSTS";
/**
 * `true` / `1`: the platform list is the configured primary only, for both
 * Bitcoin BTC and Bitcoin XBT. No code default and no env tail is tried.
 */
export const BTC_ESPLORA_NO_PUBLIC_FALLBACK_ENV =
  "BTC_ESPLORA_NO_PUBLIC_FALLBACK";

/** Truthy only for `true` or `1` (trimmed, case-insensitive). */
export function isEsploraNoPublicFallback(
  raw: string | null | undefined,
): boolean {
  const v = raw?.trim().toLowerCase() ?? "";
  return v === "true" || v === "1";
}

/** Code defaults plus the env names that replace each tail. */
export const ESPLORA_HOSTS_CONFIG = {
  bitcoin: PLATFORM_ESPLORA_FAILOVER_DEFAULTS,
  xbt: XBT_PLATFORM_ESPLORA_FAILOVER_DEFAULTS,
  bitcoinEnv: ESPLORA_FALLBACK_HOSTS_ENV,
  xbtEnv: XBT_ESPLORA_FALLBACK_HOSTS_ENV,
} as const;

const BITCOIN_EXPLORER_HOSTS = new Set(
  PLATFORM_ESPLORA_FAILOVER_DEFAULTS.map((base) => new URL(base).hostname),
);

function hostnameOf(baseUrl: string): string {
  try {
    return new URL(baseUrl).hostname.toLowerCase().replace(/\.$/, "");
  } catch {
    return "";
  }
}

/**
 * SHA-256 hosts the Bitcoin XBT tail must not use: the Bitcoin defaults, plus any
 * host named by the Bitcoin fallback env or the Bitcoin primary URL.
 */
export function bitcoinExplorerHostnames(
  bitcoinFallbackRaw: string | null | undefined,
  bitcoinPrimaryRaw?: string | null,
): ReadonlySet<string> {
  const hosts = new Set<string>(BITCOIN_EXPLORER_HOSTS);
  const sources = [bitcoinFallbackRaw, bitcoinPrimaryRaw];
  for (const raw of sources) {
    const trimmed = raw?.trim() ?? "";
    if (!trimmed) continue;
    for (const part of trimmed.split(",")) {
      const parsed = parseBtcEsploraBaseUrl(part, { allowHttp: false });
      if (!parsed.ok) continue;
      const host = hostnameOf(parsed.baseUrl);
      if (host) hosts.add(host);
    }
  }
  return hosts;
}

/**
 * Comma-separated https bases. Invalid, http, and credentialed entries are
 * dropped. Blank, missing, or all-invalid input returns `defaults`.
 * `forbidHostnames` drops those hosts; if nothing remains, `defaults` win.
 */
export function parseEsploraFallbackHosts(
  raw: string | null | undefined,
  defaults: readonly string[],
  forbidHostnames?: ReadonlySet<string>,
): string[] {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed) return [...defaults];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of trimmed.split(",")) {
    const parsed = parseBtcEsploraBaseUrl(part, { allowHttp: false });
    if (!parsed.ok) continue;
    const host = hostnameOf(parsed.baseUrl);
    if (!host || forbidHostnames?.has(host) || seen.has(host)) continue;
    seen.add(host);
    out.push(parsed.baseUrl);
  }
  return out.length > 0 ? out : [...defaults];
}

/**
 * Bitcoin tail: `ESPLORA_FALLBACK_HOSTS`.
 * Bitcoin XBT tail: `XBT_ESPLORA_FALLBACK_HOSTS`, minus Bitcoin default hosts and any
 * host in `bitcoinFallbackRaw` or `bitcoinPrimaryRaw`.
 */
export function resolveEsploraFallbackHosts(
  chain: "bitcoin" | "xbt",
  envRaw?: string | null,
  bitcoinFallbackRaw?: string | null,
  bitcoinPrimaryRaw?: string | null,
): string[] {
  if (chain === "xbt") {
    return parseEsploraFallbackHosts(
      envRaw,
      XBT_PLATFORM_ESPLORA_FAILOVER_DEFAULTS,
      bitcoinExplorerHostnames(bitcoinFallbackRaw, bitcoinPrimaryRaw),
    );
  }
  return parseEsploraFallbackHosts(envRaw, PLATFORM_ESPLORA_FAILOVER_DEFAULTS);
}
