"use client";

/**
 * One AIS Holen POST loop — Logbook / Accounts / Actuals / combined depot Holen.
 */

import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import {
  trackUmamiEvent,
  UMAMI_EVENTS,
} from "@/lib/captain/analytics/umami-event-client";
import {
  type BankAisDepotTapeNoteKind,
  bankAisDepotTapeIsIncompleteHistory,
  mergeBankAisDepotTapeKind,
  parseBankAisDepotTapeKind,
} from "@/lib/captain/bank-ais/bank-ais-depot-shared";
import { chunkBankAisHolenSyncIds } from "@/lib/captain/bank-ais/bank-ais-holen-shared";
import { bankAisActualsCreatedIds } from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  bankAisHolenUsesPositionsToast,
  bankAisIntegrationsOpenHref,
  bankAisSyncToastDescription,
} from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import {
  type StarterBudgetRulesToastCopy,
  showStarterBudgetRulesToast,
} from "@/lib/captain/budget/budget-rules-starter-toast-client-shared";
import { showCaptainResultToast } from "@/lib/captain/toast/captain-result-toast";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export type BankAisHolenSyncResponse = {
  created?: number;
  skipped?: number;
  createdIds?: string[];
  categorizeSource?: "grok" | "local";
  integrityStatus?: string;
  alreadyOnAccountName?: string | null;
  accountName?: string | null;
  destination?: string | null;
  depotTape?: string | null;
  snapshotFilled?: number;
  starterRulesCreated?: number;
  bankSignIn?: boolean;
};

export type BankAisHolenRun = {
  created: number;
  createdActuals: number;
  createdLogbook: number;
  skipped: number;
  createdIds: string[];
  categorizeSource?: "grok" | "local";
  integrityStatus?: string;
  okCount: number;
  failedCount: number;
  lastError: unknown;
  alreadyOnAccountName: string | null;
  firstAccountName: string | null;
  /** Unique Westara host when every new row landed on one account. */
  createdHostAccountName: string | null;
  /** Incomplete SECURITY tape across Holen remotes, if any. */
  depotTape: BankAisDepotTapeNoteKind | null;
  /** Westara hosts whose AIS tape was positions-only / empty this Holen. */
  depotTapeHosts: string[];
  /** Snapshot Kaufs written this Holen (not booked SECURITY txs). */
  snapshotFilled: number;
  starterRulesCreated: number;
  /** Bank asked for a sign-in. Absent means the fetch did not. */
  bankSignIn?: boolean;
  /** Logins whose Holen stopped for a sign-in. */
  signInConnectionIds?: readonly string[];
};

export function bankAisHolenToastInput(result: BankAisHolenRun): {
  createdActuals: number;
  createdLogbook: number;
  accounts: number;
  failed: number;
  alreadyOnAccountName: string | null;
  hostAccountName: string | null;
} {
  const bookedLogbook = Math.max(
    0,
    result.createdLogbook - result.snapshotFilled,
  );
  return {
    createdActuals: result.createdActuals,
    createdLogbook: bookedLogbook,
    accounts: result.okCount,
    failed: result.failedCount,
    alreadyOnAccountName: result.alreadyOnAccountName,
    hostAccountName: result.createdHostAccountName,
  };
}

export type BankAisHolenSyncPayload = BankAisHolenSyncResponse & {
  connectionId?: string;
  ok?: boolean;
  failed?: boolean;
  error?: unknown;
};

export type BankAisHolenProgress = {
  connectionId: string;
  phase: "start" | "ok" | "failed";
};

function holenHasWork(connectionIds: readonly string[]): boolean {
  return connectionIds.some((id) => id.trim().length > 0);
}

function holenDurationMs(startedAt: number): number {
  return Math.max(0, Math.round(performance.now() - startedAt));
}

export async function runBankAisHolenSync(input: {
  connectionIds: readonly string[];
  collectActualsIds: boolean;
  /** One account at a time so the sheet can show which one is fetching. */
  onProgress?: (event: BankAisHolenProgress) => void;
}): Promise<BankAisHolenRun> {
  const measure = holenHasWork(input.connectionIds);
  const startedAt = performance.now();
  if (measure) trackUmamiEvent(UMAMI_EVENTS.aisHolenStart);
  try {
    const payloads = input.onProgress
      ? await fetchBankAisHolenSyncSequential(
          input.connectionIds,
          input.onProgress,
        )
      : await fetchBankAisHolenSyncPayloads(input.connectionIds);
    const result = foldBankAisHolenSyncPayloads(
      payloads,
      input.collectActualsIds,
    );
    if (measure) {
      const duration_ms = holenDurationMs(startedAt);
      if (result.failedCount === 0 && result.okCount > 0) {
        trackUmamiEvent(UMAMI_EVENTS.aisHolenSuccess, { duration_ms });
      } else {
        trackUmamiEvent(UMAMI_EVENTS.aisHolenFailure, {
          duration_ms,
          status: result.okCount > 0 ? "partial" : "failed",
        });
      }
    }
    return result;
  } catch (err) {
    if (measure) {
      trackUmamiEvent(UMAMI_EVENTS.aisHolenFailure, {
        duration_ms: holenDurationMs(startedAt),
        status: "failed",
      });
    }
    throw err;
  }
}

async function fetchBankAisHolenSyncSequential(
  connectionIds: readonly string[],
  onProgress: (event: BankAisHolenProgress) => void,
): Promise<BankAisHolenSyncPayload[]> {
  const ids = [
    ...new Set(connectionIds.map((id) => id.trim()).filter(Boolean)),
  ];
  const url = withHouseholdPersonQuery("/api/bank-ais/sync");
  const payloads: BankAisHolenSyncPayload[] = [];
  for (const connectionId of ids) {
    onProgress({ connectionId, phase: "start" });
    const [payload] = await fetchBankAisHolenSyncChunk(url, [connectionId]);
    const row = payload ?? { connectionId, failed: true };
    payloads.push(row);
    onProgress({
      connectionId,
      phase: row.failed || row.ok === false ? "failed" : "ok",
    });
  }
  return payloads;
}

async function fetchBankAisHolenSyncPayloads(
  connectionIds: readonly string[],
): Promise<BankAisHolenSyncPayload[]> {
  const chunks = chunkBankAisHolenSyncIds(connectionIds);
  if (chunks.length === 0) return [];
  const url = withHouseholdPersonQuery("/api/bank-ais/sync");
  const payloads: BankAisHolenSyncPayload[] = [];
  for (const ids of chunks) {
    payloads.push(...(await fetchBankAisHolenSyncChunk(url, ids)));
  }
  return payloads;
}

async function fetchBankAisHolenSyncChunk(
  url: string,
  ids: readonly string[],
): Promise<BankAisHolenSyncPayload[]> {
  if (ids.length === 1) {
    const connectionId = ids[0];
    if (!connectionId) return [];
    try {
      const data = await captainFetchJson<BankAisHolenSyncResponse>(url, {
        method: "POST",
        body: JSON.stringify({ connectionId }),
      });
      return [{ ...data, connectionId, ok: true }];
    } catch (err) {
      return [{ connectionId, failed: true, error: err }];
    }
  }
  try {
    const data = await captainFetchJson<{
      results?: BankAisHolenSyncPayload[];
    }>(url, {
      method: "POST",
      body: JSON.stringify({ connectionIds: ids }),
    });
    return data.results ?? [];
  } catch (err) {
    return ids.map((connectionId) => ({
      connectionId,
      failed: true,
      error: err,
    }));
  }
}

export function foldBankAisHolenSyncPayloads(
  payloads: readonly BankAisHolenSyncPayload[],
  collectActualsIds: boolean,
): BankAisHolenRun {
  let created = 0;
  let createdActuals = 0;
  let createdLogbook = 0;
  let skipped = 0;
  const createdIds: string[] = [];
  let categorizeSource: "grok" | "local" | undefined;
  let integrityStatus: string | undefined;
  let okCount = 0;
  let failedCount = 0;
  let lastError: unknown = null;
  let alreadyOnAccountName: string | null = null;
  let firstAccountName: string | null = null;
  let depotTape: BankAisDepotTapeNoteKind | null = null;
  const depotTapeHosts: string[] = [];
  let snapshotFilled = 0;
  let starterRulesCreated = 0;
  let bankSignIn = false;
  const signInConnectionIds: string[] = [];
  const createdHosts = new Set<string>();

  for (const data of payloads) {
    if (data.failed || data.ok === false) {
      lastError = data.error ?? lastError;
      failedCount += 1;
      continue;
    }
    okCount += 1;
    created += data.created ?? 0;
    if (data.destination === "logbook") {
      createdLogbook += data.created ?? 0;
    } else {
      createdActuals += data.created ?? 0;
    }
    skipped += data.skipped ?? 0;
    if (data.alreadyOnAccountName) {
      alreadyOnAccountName = data.alreadyOnAccountName;
    }
    if (data.accountName) firstAccountName = data.accountName;
    const createdHere = data.created ?? 0;
    const host = data.accountName?.trim();
    if (createdHere > 0 && host) createdHosts.add(host);
    if (collectActualsIds) {
      createdIds.push(...bankAisActualsCreatedIds(data));
    }
    if (data.categorizeSource === "grok") categorizeSource = "grok";
    else if (!categorizeSource && data.categorizeSource) {
      categorizeSource = data.categorizeSource;
    }
    if (data.integrityStatus === "gap") integrityStatus = "gap";
    else if (!integrityStatus && data.integrityStatus) {
      integrityStatus = data.integrityStatus;
    }
    const nextTape = parseBankAisDepotTapeKind(data.depotTape);
    depotTape = mergeBankAisDepotTapeKind(depotTape, nextTape);
    const tapeHost = data.accountName?.trim();
    if (
      nextTape &&
      bankAisDepotTapeIsIncompleteHistory(nextTape) &&
      tapeHost &&
      !depotTapeHosts.includes(tapeHost)
    ) {
      depotTapeHosts.push(tapeHost);
    }
    if (data.destination === "logbook") {
      snapshotFilled += data.snapshotFilled ?? 0;
    }
    starterRulesCreated += data.starterRulesCreated ?? 0;
    if (data.bankSignIn) {
      bankSignIn = true;
      const id = data.connectionId?.trim();
      if (id && !signInConnectionIds.includes(id)) {
        signInConnectionIds.push(id);
      }
    }
  }

  return {
    created,
    createdActuals,
    createdLogbook,
    skipped,
    createdIds,
    categorizeSource,
    integrityStatus,
    okCount,
    failedCount,
    lastError,
    alreadyOnAccountName,
    firstAccountName,
    createdHostAccountName:
      createdHosts.size === 1 ? ([...createdHosts][0] ?? null) : null,
    depotTape,
    depotTapeHosts,
    snapshotFilled,
    starterRulesCreated,
    bankSignIn,
    signInConnectionIds,
  };
}

export type BankAisHolenToastCopy = {
  toastSync: (input: ReturnType<typeof bankAisHolenToastInput>) => string;
  toastSyncDepotHostFallback: string;
  toastSyncDepotPositions: (hosts: string, many: boolean) => string;
  toastSyncDepotTapeEmpty: (hosts: string, many: boolean) => string;
  toastSyncDepotPositionsHint: (many: boolean) => string;
  toastSyncFailed: string;
  toastSyncGrok: string;
  toastBankSignIn: string;
  renewAccess: string;
  toastIntegrityBalanced: string;
  toastIntegrityGap: string;
  toastStarterRules: StarterBudgetRulesToastCopy;
};

function holenDepotTapeHostLabel(
  hosts: readonly string[] | undefined,
  fallback: string,
): { hosts: string; many: boolean } {
  const unique: string[] = [];
  for (const raw of hosts ?? []) {
    const host = raw.trim();
    if (!host || unique.includes(host)) continue;
    unique.push(host);
  }
  return {
    hosts: unique.length > 0 ? unique.join(", ") : fallback,
    many: unique.length > 1,
  };
}

export function bankAisHolenDepotTapeToastTitle(
  result: Pick<
    BankAisHolenRun,
    "depotTape" | "snapshotFilled" | "depotTapeHosts"
  >,
  copy: Pick<
    BankAisHolenToastCopy,
    | "toastSyncDepotPositions"
    | "toastSyncDepotTapeEmpty"
    | "toastSyncDepotHostFallback"
  >,
): string {
  const { hosts, many } = holenDepotTapeHostLabel(
    result.depotTapeHosts,
    copy.toastSyncDepotHostFallback,
  );
  if (result.snapshotFilled > 0 || result.depotTape === "positions_filled") {
    return copy.toastSyncDepotPositions(hosts, many);
  }
  return copy.toastSyncDepotTapeEmpty(hosts, many);
}

export function bankAisSignInToastAction(
  connectionIds: readonly string[] | undefined,
  label: string,
): { label: string; onClick: () => void } {
  const unique = [
    ...new Set((connectionIds ?? []).map((id) => id.trim()).filter(Boolean)),
  ];
  const path = bankAisIntegrationsOpenHref(
    unique.length === 1 ? unique[0] : null,
  );
  return {
    label,
    onClick: () => {
      const href = withHouseholdPersonQuery(path);
      window.location.assign(
        href.endsWith("#brokers") ? href : `${href}#brokers`,
      );
    },
  };
}

export function showBankAisSignInToast(
  copy: Pick<BankAisHolenToastCopy, "toastBankSignIn" | "renewAccess">,
  connectionIds: readonly string[],
  options?: { title?: string; note?: string },
): void {
  const action = bankAisSignInToastAction(connectionIds, copy.renewAccess);
  showCaptainResultToast(
    {
      tone: "warning",
      title: options?.title ?? copy.toastBankSignIn,
      support: options?.title ? copy.toastBankSignIn : undefined,
      notes: options?.note ? [options.note] : undefined,
      actionLabel: action.label,
    },
    { onAction: action.onClick },
  );
}

export function showBankAisHolenResultToast(
  result: BankAisHolenRun,
  copy: BankAisHolenToastCopy,
  toastCaptainError: (title: string, err: unknown) => void,
): void {
  if (result.failedCount > 0 && result.lastError) {
    toastCaptainError(copy.toastSyncFailed, result.lastError);
    if (result.okCount === 0) {
      showStarterBudgetRulesToast(
        result.starterRulesCreated,
        copy.toastStarterRules,
      );
      return;
    }
  }
  const toastInput = bankAisHolenToastInput(result);
  if (result.bankSignIn && result.created === 0) {
    showBankAisSignInToast(copy, result.signInConnectionIds ?? []);
    showStarterBudgetRulesToast(
      result.starterRulesCreated,
      copy.toastStarterRules,
    );
    return;
  }
  if (bankAisHolenUsesPositionsToast({ depotTape: result.depotTape })) {
    const depotTitle = bankAisHolenDepotTapeToastTitle(result, copy);
    const hint = copy.toastSyncDepotPositionsHint(
      (result.depotTapeHosts?.length ?? 0) > 1,
    );
    if (toastInput.createdActuals > 0) {
      showCaptainResultToast({
        tone: "info",
        title: copy.toastSync(toastInput),
        support: depotTitle,
        notes: [hint],
      });
    } else {
      showCaptainResultToast({
        tone: "info",
        title: depotTitle,
        support: hint,
      });
    }
    showStarterBudgetRulesToast(
      result.starterRulesCreated,
      copy.toastStarterRules,
    );
    return;
  }
  const syncDescription = bankAisSyncToastDescription({
    created: result.created,
    categorizeSource: result.categorizeSource,
    integrityStatus: result.integrityStatus,
    grokLine: copy.toastSyncGrok,
    integrityBalanced: copy.toastIntegrityBalanced,
    integrityGap: copy.toastIntegrityGap,
  });
  if (result.bankSignIn) {
    showBankAisSignInToast(copy, result.signInConnectionIds ?? [], {
      title: copy.toastSync(toastInput),
      note: syncDescription,
    });
  } else if (syncDescription) {
    showCaptainResultToast({
      tone: "warning",
      title: copy.toastSync(toastInput),
      notes: [syncDescription],
    });
  } else {
    toast.success(copy.toastSync(toastInput));
  }
  showStarterBudgetRulesToast(
    result.starterRulesCreated,
    copy.toastStarterRules,
  );
}
