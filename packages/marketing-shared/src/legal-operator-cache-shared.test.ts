import { describe, expect, it } from "vitest";

import {
  LEGAL_OPERATOR_CACHE_CONTROL,
  LEGAL_OPERATOR_CACHE_TTL_MS,
  LEGAL_OPERATOR_FALLBACK_CACHE_CONTROL,
  LEGAL_OPERATOR_FALLBACK_TTL_MS,
  LEGAL_OPERATOR_REVALIDATE_SECONDS,
  LEGAL_OPERATOR_SWR_SECONDS,
  legalOperatorCacheControl,
} from "./legal-operator-cache-shared";

/** Neon suspends after 5 min without queries; every window must exceed it. */
const NEON_SUSPEND_MS = 5 * 60 * 1000;

function sMaxAgeSeconds(header: string): number {
  const match = /s-maxage=(\d+)/.exec(header);
  if (!match) throw new Error(`no s-maxage in ${header}`);
  return Number(match[1]);
}

describe("legal operator cache policy", () => {
  it("caches a good identity for an hour at the CDN, in memory and on marketing", () => {
    const header = legalOperatorCacheControl({});
    expect(header).toBe(LEGAL_OPERATOR_CACHE_CONTROL);
    expect(header).toContain("public");
    expect(sMaxAgeSeconds(header)).toBe(3600);
    expect(LEGAL_OPERATOR_CACHE_TTL_MS).toBe(3600 * 1000);
    expect(LEGAL_OPERATOR_REVALIDATE_SECONDS).toBe(3600);
  });

  it("keeps every success window well above Neon's 5-minute suspend timer", () => {
    expect(sMaxAgeSeconds(LEGAL_OPERATOR_CACHE_CONTROL) * 1000).toBeGreaterThan(
      NEON_SUSPEND_MS,
    );
    expect(LEGAL_OPERATOR_CACHE_TTL_MS).toBeGreaterThan(NEON_SUSPEND_MS);
    expect(LEGAL_OPERATOR_REVALIDATE_SECONDS * 1000).toBeGreaterThan(
      NEON_SUSPEND_MS,
    );
  });

  it("caps stale-while-revalidate at 5 minutes so stale layers can't chain for a day", () => {
    const match = /stale-while-revalidate=(\d+)/.exec(
      LEGAL_OPERATOR_CACHE_CONTROL,
    );
    expect(Number(match?.[1])).toBe(LEGAL_OPERATOR_SWR_SECONDS);
    expect(LEGAL_OPERATOR_SWR_SECONDS).toBeLessThanOrEqual(300);
  });

  it("never caches a DB-failure fallback at the HTTP layer and keeps it brief in memory", () => {
    const header = legalOperatorCacheControl({ fallback: true });
    expect(header).toBe(LEGAL_OPERATOR_FALLBACK_CACHE_CONTROL);
    expect(header).toBe("no-store");
    expect(LEGAL_OPERATOR_FALLBACK_TTL_MS).toBeLessThanOrEqual(60_000);
  });
});
