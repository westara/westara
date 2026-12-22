"use client";

import type { useTranslations } from "next-intl";

type BridgeTranslator = ReturnType<typeof useTranslations>;

/**
 * Resolve a raw template; fall back when Turbopack/HMR has a stale messages
 * module (MISSING_MESSAGE would otherwise crash auth Bridge preview).
 */
export function safeRaw(
  t: BridgeTranslator,
  key: string,
  fallback: string,
): string {
  if (typeof t.has === "function" && !t.has(key)) return fallback;
  try {
    const value = t.raw(key);
    return typeof value === "string" && value.length > 0 ? value : fallback;
  } catch {
    return fallback;
  }
}

/** Plain string messages with the same stale-catalog guard. */
export function safeT(
  t: BridgeTranslator,
  key: string,
  fallback: string,
): string {
  if (typeof t.has === "function" && !t.has(key)) return fallback;
  try {
    const value = t(key);
    return typeof value === "string" && value.length > 0 ? value : fallback;
  } catch {
    return fallback;
  }
}
