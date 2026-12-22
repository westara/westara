import "server-only";

import { lookup } from "node:dns/promises";

import {
  isIpLiteralHost,
  isNonPublicIpAddress,
} from "@/lib/captain/btc-watch/btc-watch-indexer-url-shared";

const DNS_TIMEOUT_MS = 5_000;

/**
 * Resolve the custom Esplora host and reject when any address is non-public.
 * Throws `SSRF_BLOCKED` (same code as the URL parser) on rejection or DNS failure.
 */
export async function assertEsploraHostIsPublic(
  baseUrl: string,
): Promise<void> {
  let hostname: string;
  try {
    hostname = new URL(baseUrl).hostname;
  } catch {
    throw new Error("SSRF_BLOCKED");
  }
  if (!hostname) throw new Error("SSRF_BLOCKED");
  if (isIpLiteralHost(hostname)) {
    if (isNonPublicIpAddress(hostname)) throw new Error("SSRF_BLOCKED");
    return;
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const addrs = await Promise.race([
      lookup(hostname, { all: true, verbatim: true }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("SSRF_BLOCKED")),
          DNS_TIMEOUT_MS,
        );
      }),
    ]);
    if (
      addrs.length === 0 ||
      addrs.some((a) => isNonPublicIpAddress(a.address))
    ) {
      throw new Error("SSRF_BLOCKED");
    }
  } catch {
    throw new Error("SSRF_BLOCKED");
  } finally {
    clearTimeout(timer);
  }
}
