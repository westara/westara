/**
 * Actuals Istwerte holen — in-flight flag lives outside the page remount
 * (`BudgetSpend` keys on year:month). Spinner stays up across month chips.
 */

import { forgetBankAisStatusShared } from "@/lib/captain/bank-ais/bank-ais-status-read-shared";

const listeners = new Set<() => void>();

let busy = false;
let inFlight: Promise<void> | null = null;

export type BankAisHolenLinePhase = "waiting" | "syncing" | "done" | "failed";

export type BankAisHolenLine = {
  id: string;
  label: string;
  phase: BankAisHolenLinePhase;
};

const EMPTY_HOLEN_LINES: readonly BankAisHolenLine[] = [];
let holenLines: readonly BankAisHolenLine[] = EMPTY_HOLEN_LINES;

function emit(): void {
  for (const listener of listeners) listener();
}

export function subscribeBankAisActualsSync(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getBankAisActualsSyncBusy(): boolean {
  return busy;
}

export function getBankAisActualsSyncBusyServer(): boolean {
  return false;
}

/** Account lines for the Holen that is running. Same array until the next change. */
export function getBankAisHolenLines(): readonly BankAisHolenLine[] {
  return holenLines;
}

export function getBankAisHolenLinesServer(): readonly BankAisHolenLine[] {
  return EMPTY_HOLEN_LINES;
}

export function seedBankAisHolenLines(
  rows: readonly { id: string; label: string }[],
): void {
  holenLines = rows
    .filter((row) => row.id.trim())
    .map((row) => ({
      id: row.id,
      label: row.label.trim() || row.id,
      phase: "waiting" as const,
    }));
  emit();
}

export function noteBankAisHolenProgress(event: {
  connectionId: string;
  phase: "start" | "ok" | "failed";
}): void {
  const phase: BankAisHolenLinePhase =
    event.phase === "start"
      ? "syncing"
      : event.phase === "ok"
        ? "done"
        : "failed";
  const id = event.connectionId;
  holenLines = holenLines.some((line) => line.id === id)
    ? holenLines.map((line) => (line.id === id ? { ...line, phase } : line))
    : [...holenLines, { id, label: id, phase }];
  emit();
}

/**
 * Starts work once and resolves when it finishes.
 * `false` when a fetch is already running.
 */
export function runBankAisActualsSync(
  work: () => Promise<void>,
): Promise<boolean> {
  if (inFlight) return Promise.resolve(false);
  busy = true;
  forgetBankAisStatusShared();
  emit();
  const job = Promise.resolve()
    .then(work)
    .finally(() => {
      inFlight = null;
      busy = false;
      holenLines = EMPTY_HOLEN_LINES;
      // Views refresh their status now: one fresh read for all of them.
      forgetBankAisStatusShared();
      emit();
    });
  inFlight = job;
  return job.then(() => true);
}

/** Starts work once. Returns false when a fetch is already running. */
export function startBankAisActualsSync(work: () => Promise<void>): boolean {
  if (inFlight) return false;
  void runBankAisActualsSync(work);
  return true;
}

/** Tests only. */
export function resetBankAisActualsSyncForTests(): void {
  inFlight = null;
  busy = false;
  holenLines = EMPTY_HOLEN_LINES;
  listeners.clear();
}
