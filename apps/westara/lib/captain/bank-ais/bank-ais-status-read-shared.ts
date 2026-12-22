/**
 * One bank connection status read per page, shared by every chip, whisper and
 * toolbar that shows it (Sachwerte asked five times, Depotumsätze twice).
 * Calls inside a short window share one request. After an action (an account
 * changed, a sync ran) the next read goes to the API: readBankAisStatusFresh,
 * or the sync store forgets the shared read.
 */

import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import type { BankAisPlatformStatus } from "@/lib/captain/bank-ais/bank-ais-shared";

/** Covers one page load (several components, dev StrictMode twice). */
export const BANK_AIS_STATUS_SHARE_MS = 5_000;

type Entry = { at: number; promise: Promise<BankAisPlatformStatus> };

const entries = new Map<string, Entry>();

export function readBankAisStatusShared(
  url: string,
  fetchStatus: (
    url: string,
  ) => Promise<BankAisPlatformStatus> = captainFetchJson<BankAisPlatformStatus>,
  now: () => number = Date.now,
): Promise<BankAisPlatformStatus> {
  const hit = entries.get(url);
  if (hit && now() - hit.at < BANK_AIS_STATUS_SHARE_MS) return hit.promise;
  const promise = fetchStatus(url);
  entries.set(url, { at: now(), promise });
  // A failed read is not shared: the next caller tries again.
  promise.catch(() => {
    if (entries.get(url)?.promise === promise) entries.delete(url);
  });
  return promise;
}

/** A sync started or ended: the next read goes to the API. */
export function forgetBankAisStatusShared(): void {
  entries.clear();
}

/**
 * After an action: a read from before it must not answer. Every shared read
 * is dropped (other person scopes changed too); this one is shared from now on.
 */
export function readBankAisStatusFresh(
  url: string,
  fetchStatus?: (url: string) => Promise<BankAisPlatformStatus>,
  now?: () => number,
): Promise<BankAisPlatformStatus> {
  forgetBankAisStatusShared();
  return readBankAisStatusShared(url, fetchStatus, now);
}
