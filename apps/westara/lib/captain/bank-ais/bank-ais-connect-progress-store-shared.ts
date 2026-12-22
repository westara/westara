/**
 * Bank connect (`/complete`) stays alive after the return sheet closes.
 * One POST per connection. The sheet can close and reopen onto the same job.
 */

import {
  getBankAisActualsSyncBusy,
  getBankAisHolenLines,
} from "@/lib/captain/bank-ais/bank-ais-actuals-sync-store-shared";

const listeners = new Set<() => void>();

export type BankAisProgressLeftKind = "connect" | "holen";

let connectBusy = false;
let connectConnectionId: string | null = null;
let leftKind: BankAisProgressLeftKind | null = null;
/** Bank the captain left, kept after Holen lines are cleared. */
let leftConnectionId: string | null = null;
const inflight = new Map<string, Promise<unknown>>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function subscribeBankAisConnectProgress(
  listener: () => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getBankAisConnectProgressBusy(): boolean {
  return connectBusy;
}

export function getBankAisConnectProgressBusyServer(): boolean {
  return false;
}

export function getBankAisConnectProgressConnectionId(): string | null {
  return connectConnectionId;
}

export function getBankAisConnectProgressConnectionIdServer(): string | null {
  return null;
}

export function getBankAisProgressLeftKind(): BankAisProgressLeftKind | null {
  return leftKind;
}

export function getBankAisProgressLeftKindServer(): BankAisProgressLeftKind | null {
  return null;
}

export function getBankAisProgressLeftConnectionId(): string | null {
  return leftConnectionId;
}

/** Connect is still importing, or Holen is listing each account. */
export function bankAisFetchJobLive(): boolean {
  return (
    connectBusy ||
    (getBankAisActualsSyncBusy() && getBankAisHolenLines().length > 0)
  );
}

export function noteBankAisProgressLeftFromJobs(): void {
  const holenLive =
    getBankAisActualsSyncBusy() && getBankAisHolenLines().length > 0;
  const kind: BankAisProgressLeftKind = holenLive ? "holen" : "connect";
  const connectionId = holenLive
    ? (getBankAisHolenLines()[0]?.id ?? connectConnectionId)
    : connectConnectionId;
  if (leftKind === kind && leftConnectionId === connectionId) return;
  leftKind = kind;
  leftConnectionId = connectionId;
  emit();
}

export function clearBankAisProgressLeft(): void {
  if (leftKind == null && leftConnectionId == null) return;
  leftKind = null;
  leftConnectionId = null;
  emit();
}

/**
 * The progress sheet is closed, but the captain can still open it.
 * Stays true after the job ends until they open the sheet once.
 */
export function bankAisProgressCanReopen(input: {
  sheetOpen: boolean;
  connectBusy: boolean;
  holenBusy: boolean;
  holenLineCount: number;
  leftKind: BankAisProgressLeftKind | null;
}): boolean {
  if (input.sheetOpen) return false;
  if (input.connectBusy) return true;
  if (input.holenBusy && input.holenLineCount > 0) return true;
  return input.leftKind != null;
}

/**
 * Runs `load` once per connection until it settles.
 * A second caller awaits the same promise and does not POST again.
 */
export function fetchBankAisConnectCompleteOnce<T>(
  connectionId: string,
  load: () => Promise<T>,
): Promise<T> {
  const existing = inflight.get(connectionId) as Promise<T> | undefined;
  if (existing) return existing;
  connectBusy = true;
  connectConnectionId = connectionId;
  emit();
  const job = load().finally(() => {
    inflight.delete(connectionId);
    connectBusy = inflight.size > 0;
    emit();
  });
  inflight.set(connectionId, job);
  return job;
}

/** Tests only. */
export function resetBankAisConnectProgressForTests(): void {
  inflight.clear();
  connectBusy = false;
  connectConnectionId = null;
  leftKind = null;
  leftConnectionId = null;
  listeners.clear();
}
