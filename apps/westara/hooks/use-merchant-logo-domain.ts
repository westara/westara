"use client";

import { useEffect, useState } from "react";

import { captainFetchResult } from "@/lib/api/captain-fetch-shared";
import {
  merchantLogoShouldResolve,
  merchantLogoTransactionQuery,
} from "@/lib/captain/merchants/merchant-logo-query-shared";

const memory = new Map<string, string | null>();
const inflight = new Map<string, Promise<string | null>>();

type Waiter = {
  key: string;
  label: string;
  country: string | null;
  resolve: (domain: string | null) => void;
};

function memoryKey(label: string, country: string | null): string {
  return country ? `${label}\n${country}` : label;
}

const queue: Waiter[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

async function flushMerchantLogoQueue(): Promise<void> {
  timer = null;
  const batch = queue.splice(0, 40);
  if (queue.length > 0)
    timer = setTimeout(() => void flushMerchantLogoQueue(), 0);
  const seen = new Set<string>();
  const queries: { label: string; country: string | null }[] = [];
  for (const waiter of batch) {
    if (seen.has(waiter.key)) continue;
    seen.add(waiter.key);
    queries.push({ label: waiter.label, country: waiter.country });
  }
  const byKey = new Map<string, string | null>();
  let result: Awaited<
    ReturnType<typeof captainFetchResult<{ domains?: unknown }>>
  >;
  try {
    result = await captainFetchResult<{ domains?: unknown }>(
      "/api/merchant-logos/resolve",
      {
        method: "POST",
        body: JSON.stringify({ queries }),
        throwOnError: false,
      },
    );
  } catch {
    for (const waiter of batch) {
      inflight.delete(waiter.key);
      waiter.resolve(null);
    }
    return;
  }
  const domains = result.ok ? result.data.domains : null;
  if (Array.isArray(domains)) {
    queries.forEach((query, index) => {
      const domain = domains[index];
      byKey.set(
        memoryKey(query.label, query.country),
        typeof domain === "string" ? domain : null,
      );
    });
    for (const [key, domain] of byKey) memory.set(key, domain);
  }
  for (const waiter of batch) {
    const domain = byKey.get(waiter.key) ?? null;
    inflight.delete(waiter.key);
    waiter.resolve(result.ok ? domain : null);
  }
}

function requestMerchantLogoDomain(
  label: string,
  country: string | null,
): Promise<string | null> {
  const key = memoryKey(label, country);
  const known = memory.get(key);
  if (known !== undefined) return Promise.resolve(known);
  const existing = inflight.get(key);
  if (existing) return existing;
  const promise = new Promise<string | null>((resolve) => {
    queue.push({ key, label, country, resolve });
    if (timer == null)
      timer = setTimeout(() => void flushMerchantLogoQueue(), 40);
  });
  inflight.set(key, promise);
  return promise;
}

/**
 * A company resolves once. A pinned phrase wins on the server before Logo.dev.
 * A listed person stays local. An unmarked name can be posted so a pin can
 * match; the server still does not send that name to Logo.dev.
 * The posted line is the booking text. A foreign city stays on that line.
 */
export function useMerchantLogoDomain(source: string): string | null {
  const parsed = merchantLogoTransactionQuery(source);
  const label = source.trim().slice(0, 240);
  const country = parsed?.country ?? null;
  const post = merchantLogoShouldResolve(source);
  const key = post && label ? memoryKey(label, country) : null;
  const [hit, setHit] = useState<{
    key: string;
    domain: string | null;
  } | null>(null);

  useEffect(() => {
    if (!label || !key) return;
    let live = true;
    void requestMerchantLogoDomain(label, country).then((domain) => {
      if (live) setHit({ key, domain });
    });
    return () => {
      live = false;
    };
  }, [label, country, key]);

  if (!label || !key) return null;
  return hit?.key === key ? hit.domain : null;
}
