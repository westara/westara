import "server-only";

import {
  buildPlatformEsploraFailoverUrls,
  esploraFailoverHostname,
} from "@/lib/captain/btc-watch/esplora-failover-shared";
import { resolveEsploraFallbackHosts } from "@/lib/captain/btc-watch/esplora-hosts-config";
import {
  XBT_INDEXER_PROBE_ADDRESS,
  type XbtIndexerHop,
  type XbtIndexerProbe,
} from "@/lib/ops/ops-xbt-indexer-probe-shared";
import { policyXbtPlatformEsploraBaseUrl } from "@/lib/ops/platform-policy";
import { ensurePlatformRuntimeSettingsLoaded } from "@/lib/ops/platform-runtime-settings";

const TIP_TIMEOUT_MS = 4_000;
const ADDRESS_TIMEOUT_MS = 4_000;

async function readWithTimeout(
  url: string,
  timeoutMs: number,
  fetchImpl: typeof fetch,
): Promise<
  | { ok: true; status: number; body: string; ms: number }
  | { ok: false; status: number | null; timedOut: boolean; ms: number }
> {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
      cache: "no-store",
      redirect: "manual",
    });
    if (res.status >= 300 && res.status < 400) {
      await res.body?.cancel();
      return {
        ok: false,
        status: res.status,
        timedOut: false,
        ms: Date.now() - started,
      };
    }
    const body = await res.text();
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        timedOut: false,
        ms: Date.now() - started,
      };
    }
    return {
      ok: true,
      status: res.status,
      body,
      ms: Date.now() - started,
    };
  } catch (err) {
    const aborted =
      err instanceof Error &&
      (err.name === "AbortError" ||
        err.name === "TimeoutError" ||
        /aborted|timeout/i.test(err.message));
    return {
      ok: false,
      status: null,
      timedOut: aborted,
      ms: Date.now() - started,
    };
  } finally {
    clearTimeout(timer);
  }
}

function parseTip(body: string): number | null {
  try {
    const tip = JSON.parse(body) as unknown;
    const n =
      typeof tip === "number"
        ? tip
        : typeof tip === "string"
          ? Number(tip)
          : Number.NaN;
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

function parseAddressList(body: string): boolean {
  try {
    return Array.isArray(JSON.parse(body) as unknown);
  } catch {
    return false;
  }
}

/**
 * Walk the Bitcoin XBT host list the sync uses. Stop on the first host
 * that returns an address list. No zpub, no balance, no captain data.
 */
export async function probeXbtIndexerHops(
  fetchImpl: typeof fetch = fetch,
): Promise<XbtIndexerProbe> {
  await ensurePlatformRuntimeSettingsLoaded();
  const hosts = buildPlatformEsploraFailoverUrls({
    primary: policyXbtPlatformEsploraBaseUrl(),
    defaults: resolveEsploraFallbackHosts(
      "xbt",
      process.env.XBT_ESPLORA_FALLBACK_HOSTS,
      process.env.ESPLORA_FALLBACK_HOSTS,
      process.env.BTC_ESPLORA_URL,
    ),
  });
  const hops: XbtIndexerHop[] = [];
  let answeringHost: string | null = null;

  for (const base of hosts) {
    const host = esploraFailoverHostname(base);
    if (!host) continue;
    const tip = await readWithTimeout(
      `${base}/blocks/tip/height`,
      TIP_TIMEOUT_MS,
      fetchImpl,
    );
    if (!tip.ok) {
      hops.push({
        host,
        outcome: tip.timedOut ? "timeout" : tip.status ? "http" : "unreachable",
        latencyMs: null,
        tipHeight: null,
        httpStatus: tip.status,
      });
      continue;
    }
    const tipHeight = parseTip(tip.body);
    const address = await readWithTimeout(
      `${base}/address/${XBT_INDEXER_PROBE_ADDRESS}/utxo`,
      ADDRESS_TIMEOUT_MS,
      fetchImpl,
    );
    if (address.ok && parseAddressList(address.body)) {
      hops.push({
        host,
        outcome: "answered",
        latencyMs: address.ms,
        tipHeight,
        httpStatus: address.status,
      });
      answeringHost = host;
      break;
    }
    if (address.ok) {
      hops.push({
        host,
        outcome: "http",
        latencyMs: null,
        tipHeight,
        httpStatus: address.status,
      });
      continue;
    }
    hops.push({
      host,
      outcome:
        tipHeight != null
          ? address.timedOut
            ? "tip_only"
            : address.status
              ? "http"
              : "unreachable"
          : address.timedOut
            ? "timeout"
            : address.status
              ? "http"
              : "unreachable",
      latencyMs: null,
      tipHeight,
      httpStatus: address.status,
    });
  }

  return {
    ok: answeringHost != null,
    answeringHost,
    hops,
    generatedAt: new Date().toISOString(),
  };
}
