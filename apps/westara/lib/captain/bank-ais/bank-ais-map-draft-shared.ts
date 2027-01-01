/**
 * Client-safe Open Banking Zuweisen drafts.
 * No vendor, DB, or React.
 */

import {
  bankAisHolderLooksJoint,
  bankAisHolderRelation,
  bankAisHoldersAllowAutoLink,
  bankAisInferSelfHolderKeys,
} from "@/lib/captain/bank-ais/bank-ais-account-identity-shared";
import {
  type AisDuplicateSiblingLink,
  type BankAisRemoteKind,
  bankAisAccountCanHostRemoteKind,
  bankAisCompactIban,
  bankAisIbanLast4,
  bankAisMayIbanAutoMatch,
  bankAisRemotesGluedOntoCashHost,
  listAisDuplicateAccountSiblings,
  listAisIbanSiblings,
  matchCaptainAccountForAisRemote,
  matchRevokedAisAccount,
  pickUniqueAisIbanSibling,
  refineAggregationAccountKind,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  type BankAisTypedAccountRow,
  listTypedAccountsForAisRemote,
  pickTypedAccountForAisRemote,
} from "@/lib/captain/bank-ais/bank-ais-typed-account-shared";

/**
 * Pre-selected Westara row (connect started from that account) takes the
 * first remote it can actually host — not merely index 0, and not cash-only.
 * Volksbank often lists Giro before SECURITY; a depot shell must still attach.
 */
export function resolveAisPreferredAccountMode(input: {
  preferredAccountId: string | null | undefined;
  preferredAccountType?: string | null;
  preferredOwner?: string | null;
  remoteKind?: BankAisRemoteKind | null;
  holderName?: string | null;
  preferredConsumed?: boolean;
}): "preferred" | "defer" {
  if (input.preferredConsumed) return "defer";
  if (!input.preferredAccountId?.trim()) return "defer";
  if (
    !bankAisPreferredHostTakesRemote(
      input.preferredAccountType,
      input.remoteKind,
    )
  ) {
    return "defer";
  }
  // The captain picked this row. An empty Inhaber still backfills from AIS.
  if (
    input.preferredOwner?.trim() &&
    !bankAisHoldersAllowAutoLink(input.holderName, input.preferredOwner)
  ) {
    return "defer";
  }
  return "preferred";
}

/**
 * Preferred Giro stays Giro — do not pin Termineinlage or a card onto it.
 * Preferred depot takes SECURITY even when the bank listed cash first.
 */
export function bankAisPreferredHostTakesRemote(
  accountType: string | null | undefined,
  kind?: BankAisRemoteKind | null,
): boolean {
  if (kind === "depot") return accountType === "bank_portfolio";
  if (kind === "cash") {
    return accountType === "bank_cash" || accountType === "other";
  }
  if (kind === "loan") {
    return accountType === "loan" || accountType === "other";
  }
  if (kind === "membership") {
    return accountType === "membership" || accountType === "other";
  }
  if (kind === "card") {
    return (
      accountType === "credit_card" ||
      accountType === "bank_cash" ||
      accountType === "other"
    );
  }
  return false;
}

/** One remote consumes the pre-selected Westara row — stored host first. */
export function bankAisPreferredMapRemoteId(input: {
  remotes: readonly {
    id: string;
    accountId?: string | null;
    remoteKind?: BankAisRemoteKind | null;
    remoteHolderName?: string | null;
  }[];
  cash: readonly {
    id: string;
    accountType?: string | null;
    ownerLabel?: string | null;
  }[];
  preferredAccountId: string | null | undefined;
}): string | null {
  const preferredId = input.preferredAccountId?.trim();
  if (!preferredId) return null;
  const preferred = input.cash.find((row) => row.id === preferredId);
  if (!preferred) return null;
  const stored = input.remotes.find(
    (row) => row.accountId?.trim() === preferredId,
  );
  if (stored) return stored.id;
  const compatible = input.remotes.filter((row) => {
    if (row.accountId?.trim()) return false;
    return (
      resolveAisPreferredAccountMode({
        preferredAccountId: preferredId,
        preferredAccountType: preferred.accountType,
        preferredOwner: preferred.ownerLabel,
        remoteKind: row.remoteKind,
        holderName: row.remoteHolderName,
      }) === "preferred"
    );
  });
  return compatible.length === 1 ? (compatible[0]?.id ?? null) : null;
}

export const BANK_AIS_MAP_ACTIONS = ["link", "create", "skip"] as const;

export type BankAisMapAction = (typeof BANK_AIS_MAP_ACTIONS)[number];

export function isBankAisMapAction(
  value: string | null | undefined,
): value is BankAisMapAction {
  return value === "link" || value === "create" || value === "skip";
}

/** Extra remotes default to skip when one Captain row is already linked. */
export function defaultBankAisMapAction(input: {
  accountId: string | null | undefined;
  householdAlreadyLinked: boolean;
  kind?: BankAisRemoteKind | null;
  otherHolder?: boolean;
}): BankAisMapAction {
  if (input.accountId?.trim()) return "link";
  // Shares and unclassified products stay skipped until the captain opts in.
  if (input.kind === "membership" || input.kind === "unknown") return "skip";
  if (input.otherHolder) return "create";
  if (input.kind && input.kind !== "cash") return "create";
  return input.householdAlreadyLinked ? "skip" : "create";
}

export type BankAisMapDraft = {
  action: BankAisMapAction;
  accountId: string | null;
};

export function buildBankAisMapDraft(
  group: readonly { id: string; accountId: string | null }[],
): Record<string, BankAisMapDraft> {
  const alreadyLinked = group.some((row) => row.accountId?.trim());
  const draft: Record<string, BankAisMapDraft> = {};
  for (const row of group) {
    draft[row.id] = {
      action: defaultBankAisMapAction({
        accountId: row.accountId,
        householdAlreadyLinked: alreadyLinked,
      }),
      accountId: row.accountId,
    };
  }
  return draft;
}

export function listCaptainCashMatchingAisRemote<
  T extends {
    id: string;
    iban?: string | null;
    ibanLast4?: string | null;
    nativeCurrency?: string | null;
    accountType?: string | null;
    ownerLabel?: string | null;
  },
>(input: {
  iban?: string | null;
  ibanMasked?: string | null;
  currency?: string | null;
  kind?: BankAisRemoteKind | null;
  holderName?: string | null;
  cash: readonly T[];
}): T[] {
  if (!bankAisMayIbanAutoMatch(input.kind)) return [];
  const last4 =
    bankAisIbanLast4(input.iban) ?? bankAisIbanLast4(input.ibanMasked);
  const cash = input.cash.filter((row) => {
    if (!bankAisHoldersAllowAutoLink(input.holderName, row.ownerLabel)) {
      return false;
    }
    return bankAisAccountCanHostRemoteKind(
      row.accountType ?? "bank_cash",
      input.kind,
    );
  });
  return listAisIbanSiblings({
    accountId: "",
    iban: input.iban,
    ibanLast4: last4,
    currency: input.currency,
    cash,
  });
}

/**
 * True when 2+ cash rows store the same full IBAN.
 * Last-4 twins, and rows with no full IBAN, are not a merge.
 */
export function bankAisMapShouldSuggestMerge(
  hits: readonly { iban?: string | null }[],
  remoteKind?: BankAisRemoteKind | null,
): boolean {
  if (!bankAisMayIbanAutoMatch(remoteKind)) return false;
  const counts = new Map<string, number>();
  for (const row of hits) {
    const iban = bankAisCompactIban(row.iban);
    if (!iban) continue;
    counts.set(iban, (counts.get(iban) ?? 0) + 1);
  }
  for (const count of counts.values()) {
    if (count >= 2) return true;
  }
  return false;
}

export function resolveUnmappedBankAisMapDraft(input: {
  ibanMasked?: string | null;
  kind?: BankAisRemoteKind | null;
  holderName?: string | null;
  otherHolder?: boolean;
  cash: readonly {
    id: string;
    iban?: string | null;
    ibanLast4?: string | null;
    nativeCurrency?: string | null;
    accountType?: string | null;
    ownerLabel?: string | null;
  }[];
  takenIds: ReadonlySet<string>;
  householdAlreadyLinked: boolean;
}): BankAisMapDraft {
  const hits = listCaptainCashMatchingAisRemote({
    ibanMasked: input.ibanMasked,
    kind: input.kind,
    holderName: input.holderName,
    cash: input.cash,
  });
  const available = hits.filter((row) => !input.takenIds.has(row.id));
  if (available.length === 0 && hits.length > 0) {
    return { action: "skip", accountId: null };
  }
  if (available.length > 1) {
    return { action: "link", accountId: null };
  }
  return {
    action: defaultBankAisMapAction({
      accountId: null,
      householdAlreadyLinked: input.householdAlreadyLinked,
      kind: input.kind,
      otherHolder: input.otherHolder,
    }),
    accountId: null,
  };
}

const BANK_AIS_MAP_KIND_RANK: Record<BankAisRemoteKind, number> = {
  cash: 0,
  savings: 1,
  card: 2,
  depot: 3,
  bausparen: 4,
  loan: 5,
  membership: 6,
  unknown: 7,
};

/** Zuweisen order: Giro, Sparen, Karte, Depot, Bauspar, Kredit, Mitgliedschaft, Unklar. */
export function bankAisMapKindRank(
  kind: BankAisRemoteKind | null | undefined,
): number {
  if (!kind) return BANK_AIS_MAP_KIND_RANK.unknown;
  return BANK_AIS_MAP_KIND_RANK[kind];
}

function bankAisCardHolderKey(name: string | null | undefined): string {
  return (name ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

function bankAisMaskedIbanPresent(masked: string | null | undefined): boolean {
  const compact = (masked ?? "").replace(/\s+/g, "");
  return compact.length >= 4 && /\d/.test(compact);
}

type BankAisCardPairRow = {
  id: string;
  accountId?: string | null;
  remoteKind?: BankAisRemoteKind | null;
  remoteProductCode?: string | null;
  remoteDisplayName?: string | null;
  ibanMasked?: string | null;
  remoteHolderName?: string | null;
};

function bankAisCardProductCode(row: BankAisCardPairRow): string {
  return (row.remoteProductCode ?? "").trim().toUpperCase();
}

function bankAisCardProductName(row: BankAisCardPairRow): string {
  return (row.remoteDisplayName ?? "").trim().toLowerCase();
}

function bankAisCardIsBillingAccount(row: BankAisCardPairRow): boolean {
  if (bankAisCardProductCode(row) === "KREDITKARTENKONTO") return true;
  return /\bkartenkonto\b/.test(bankAisCardProductName(row));
}

function bankAisCardIsPlastic(row: BankAisCardPairRow): boolean {
  if (bankAisCardIsBillingAccount(row)) return false;
  if (bankAisCardProductCode(row) === "KREDITKARTE") return true;
  return row.remoteKind === "card" && !bankAisMaskedIbanPresent(row.ibanMasked);
}

/**
 * Keep the billing account (IBAN + Umsätze). Start the plastic on skip
 * when the Inhaber matches. Two KREDITKARTE rows that both have an IBAN stay.
 */
export function bankAisCardPlasticSkipIds(
  rows: readonly BankAisCardPairRow[],
): Set<string> {
  const groups = new Map<string, BankAisCardPairRow[]>();
  for (const row of rows) {
    const key = bankAisCardHolderKey(row.remoteHolderName);
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }
  const skip = new Set<string>();
  for (const group of groups.values()) {
    const billing = new Set<string>();
    for (const row of group) {
      if (bankAisCardIsBillingAccount(row)) billing.add(row.id);
    }
    const cards = group.filter(
      (row) =>
        row.remoteKind === "card" ||
        bankAisCardProductCode(row) === "KREDITKARTE" ||
        bankAisCardProductCode(row) === "KREDITKARTENKONTO",
    );
    const withIban = cards.filter((row) =>
      bankAisMaskedIbanPresent(row.ibanMasked),
    );
    const withoutIban = cards.filter(
      (row) => !bankAisMaskedIbanPresent(row.ibanMasked),
    );
    if (billing.size === 0 && withIban.length >= 1 && withoutIban.length >= 1) {
      for (const row of withIban) billing.add(row.id);
    }
    if (billing.size === 0) continue;
    const billingRows = group.filter((row) => billing.has(row.id));
    for (const row of group) {
      if (billing.has(row.id)) continue;
      if (row.accountId?.trim()) continue;
      if (!bankAisCardIsPlastic(row)) continue;
      const twoRealCards =
        bankAisCardProductCode(row) === "KREDITKARTE" &&
        bankAisMaskedIbanPresent(row.ibanMasked) &&
        billingRows.every(
          (sibling) =>
            bankAisCardProductCode(sibling) === "KREDITKARTE" &&
            bankAisMaskedIbanPresent(sibling.ibanMasked),
        );
      if (twoRealCards) continue;
      skip.add(row.id);
    }
  }
  return skip;
}

export function buildBankAisMapDraftWithCash(
  group: readonly {
    id: string;
    accountId: string | null;
    ibanMasked?: string | null;
    remoteKind?: BankAisRemoteKind | null;
    remoteProductCode?: string | null;
    remoteHolderName?: string | null;
    remoteDisplayName?: string | null;
    providerAccountId?: string | null;
    institutionId?: string | null;
    institutionName?: string | null;
  }[],
  cash: readonly BankAisTypedAccountRow[],
  options?: {
    revoked?: readonly {
      status: string;
      accountId?: string | null;
      providerAccountId?: string | null;
      ibanMasked?: string | null;
      remoteKind?: BankAisRemoteKind | null;
      institutionId?: string | null;
      updatedAt?: string | null;
    }[];
    /** Connecting captain — own vs Vollmacht, not majority Inhaber. */
    actorHolders?: readonly (string | null | undefined)[];
    preferredAccountId?: string | null;
    /** The connecting captain. Another person's typed account is never offered. */
    actorUserId?: string | null;
  },
): Record<string, BankAisMapDraft> {
  const taken = new Set<string>();
  const revoked = options?.revoked ?? [];
  const preferredRemoteId = bankAisPreferredMapRemoteId({
    remotes: group,
    cash,
    preferredAccountId: options?.preferredAccountId,
  });
  const accountTypeById = new Map(
    cash.map((row) => [row.id, row.accountType ?? "bank_cash"] as const),
  );
  const hostsCash = (accountId: string | null | undefined): boolean => {
    const id = accountId?.trim();
    if (!id) return false;
    const accountType = accountTypeById.get(id);
    if (!accountType) return false;
    return bankAisAccountCanHostRemoteKind(accountType, "cash");
  };
  const hostsRemote = (
    accountId: string | null | undefined,
    kind: BankAisRemoteKind | null | undefined,
  ): boolean => {
    const id = accountId?.trim();
    if (!id) return false;
    const accountType = accountTypeById.get(id);
    if (!accountType) return false;
    return bankAisAccountCanHostRemoteKind(accountType, kind);
  };
  const alreadyLinkedCash = group.some((row) => hostsCash(row.accountId));
  const { selfKeys, householdKeys } = bankAisInferSelfHolderKeys({
    remoteHolders: group.map((row) => row.remoteHolderName),
    accountOwners: cash.map((row) => row.ownerLabel),
    actorHolders: options?.actorHolders,
  });
  const draft: Record<string, BankAisMapDraft> = {};
  const gluedIds = new Set(bankAisRemotesGluedOntoCashHost(group));
  const ordered = [...group].sort((left, right) => {
    const leftLinked = Boolean(
      left.accountId?.trim() && hostsRemote(left.accountId, left.remoteKind),
    );
    const rightLinked = Boolean(
      right.accountId?.trim() && hostsRemote(right.accountId, right.remoteKind),
    );
    if (leftLinked === rightLinked) return 0;
    return leftLinked ? -1 : 1;
  });
  for (const row of ordered) {
    const kind = refineAggregationAccountKind(
      row.remoteKind,
      row.remoteDisplayName,
    );
    const existing = row.accountId?.trim();
    if (existing && hostsRemote(existing, kind) && !gluedIds.has(row.id)) {
      taken.add(existing);
      draft[row.id] = { action: "link", accountId: existing };
      continue;
    }
    const reconnected = matchRevokedAisAccount({
      live: { ...row, remoteKind: kind },
      revoked,
      cash,
      takenIds: taken,
    });
    if (reconnected) {
      taken.add(reconnected);
      draft[row.id] = { action: "link", accountId: reconnected };
      continue;
    }
    const matched = matchCaptainAccountForAisRemote({
      cash,
      ibanMasked: row.ibanMasked,
      kind,
      holderName: row.remoteHolderName,
      displayName: row.remoteDisplayName,
      takenIds: taken,
    });
    if (matched) {
      taken.add(matched);
      draft[row.id] = { action: "link", accountId: matched };
      continue;
    }
    const preferredId = options?.preferredAccountId?.trim();
    if (
      row.id === preferredRemoteId &&
      preferredId &&
      !taken.has(preferredId) &&
      hostsRemote(preferredId, kind)
    ) {
      taken.add(preferredId);
      draft[row.id] = { action: "link", accountId: preferredId };
      continue;
    }
    const relation = bankAisHolderRelation({
      holder: row.remoteHolderName,
      selfKeys,
      householdKeys,
    });
    draft[row.id] = resolveUnmappedBankAisMapDraft({
      ibanMasked: row.ibanMasked,
      kind,
      holderName: row.remoteHolderName,
      otherHolder: relation === "other",
      cash,
      takenIds: taken,
      householdAlreadyLinked: alreadyLinkedCash || [...taken].some(hostsCash),
    });
  }
  // Only what would become a new account: it may be one the captain typed in.
  for (const typedKind of ["cash", "savings"] as const) {
    const open = ordered.flatMap((row) => {
      const kind = refineAggregationAccountKind(
        row.remoteKind,
        row.remoteDisplayName,
      );
      if (kind !== typedKind || draft[row.id]?.action !== "create") return [];
      const relation = bankAisHolderRelation({
        holder: row.remoteHolderName,
        selfKeys,
        householdKeys,
      });
      // Someone else's account. Without a known own name nobody is "else".
      if (relation === "other" && selfKeys.size > 0) return [];
      const remote = {
        kind,
        displayName: row.remoteDisplayName,
        holderName: row.remoteHolderName,
        institutionName: row.institutionName,
      };
      const candidates = listTypedAccountsForAisRemote({
        remote,
        accounts: cash,
        takenIds: taken,
        ownerUserId: options?.actorUserId,
      });
      return candidates.length > 0
        ? [{ id: row.id, relation, remote, candidates }]
        : [];
    });
    for (const item of open) {
      const sure =
        open.length === 1 &&
        (item.relation === "self" || item.relation === "unknown") &&
        !bankAisHolderLooksJoint(item.remote.holderName)
          ? pickTypedAccountForAisRemote(item.candidates, item.remote)
          : null;
      if (sure) taken.add(sure.id);
      // Not sure: nothing is chosen, and saving waits for the captain's answer.
      draft[item.id] = { action: "link", accountId: sure?.id ?? null };
    }
  }
  const plasticSkips = bankAisCardPlasticSkipIds(
    ordered.map((row) => ({
      ...row,
      remoteKind: refineAggregationAccountKind(
        row.remoteKind,
        row.remoteDisplayName,
      ),
    })),
  );
  for (const id of plasticSkips) {
    if (draft[id]?.action !== "create") continue;
    draft[id] = { action: "skip", accountId: null };
  }
  return draft;
}

/** Westara cash this remote's last-4 already uses — skip, do not mint a twin. */
export function bankAisMapTakenCashName(input: {
  ibanMasked?: string | null;
  kind?: BankAisRemoteKind | null;
  holderName?: string | null;
  cash: readonly {
    id: string;
    name?: string | null;
    iban?: string | null;
    ibanLast4?: string | null;
    nativeCurrency?: string | null;
    accountType?: string | null;
    ownerLabel?: string | null;
  }[];
  takenIds: ReadonlySet<string>;
}): string | null {
  const hits = listCaptainCashMatchingAisRemote({
    ibanMasked: input.ibanMasked,
    kind: input.kind,
    holderName: input.holderName,
    cash: input.cash,
  });
  const taken = hits.find((row) => input.takenIds.has(row.id));
  if (!taken) return null;
  return taken.name?.trim() || "";
}

/** Draft link targets except this remote. */
export function bankAisMapTakenAccountIds(
  draft: Record<string, BankAisMapDraft>,
  exceptRowId: string,
): Set<string> {
  const taken = new Set<string>();
  for (const [id, item] of Object.entries(draft)) {
    if (id === exceptRowId || item.action !== "link") continue;
    const accountId = item.accountId?.trim();
    if (accountId) taken.add(accountId);
  }
  return taken;
}

/** Remote IBAN already using this cash row in the map draft (except this remote). */
export function bankAisMapTakenByIban(input: {
  accountId: string;
  exceptRowId: string;
  draft: Record<string, BankAisMapDraft>;
  remotes: readonly { id: string; ibanMasked?: string | null }[];
}): string | null {
  for (const remote of input.remotes) {
    if (remote.id === input.exceptRowId) continue;
    const item = input.draft[remote.id];
    if (item?.action === "link" && item.accountId === input.accountId) {
      const label = remote.ibanMasked?.trim();
      return label || remote.id;
    }
  }
  return null;
}

export type AisDuplicateCashSibling = { id: string; name: string };

/** Same full IBAN + compatible product — never a last-4 collision. */
export function findAisDuplicateCashSiblings(input: {
  accountId: string;
  ibanLast4?: string | null;
  iban?: string | null;
  currency?: string | null;
  cash: readonly {
    id: string;
    name: string;
    ibanLast4?: string | null;
    iban?: string | null;
    nativeCurrency?: string | null;
    aisLinks?: readonly AisDuplicateSiblingLink[];
  }[];
}): AisDuplicateCashSibling[] {
  return listAisDuplicateAccountSiblings(input).map((row) => ({
    id: row.id,
    name: row.name,
  }));
}

export function findAisDuplicateCashSibling(input: {
  accountId: string;
  ibanLast4?: string | null;
  iban?: string | null;
  currency?: string | null;
  cash: readonly {
    id: string;
    name: string;
    ibanLast4?: string | null;
    iban?: string | null;
    nativeCurrency?: string | null;
    aisLinks?: readonly AisDuplicateSiblingLink[];
  }[];
}): AisDuplicateCashSibling | null {
  const pick = pickUniqueAisIbanSibling(input);
  return pick ? { id: pick.id, name: pick.name } : null;
}

/** Mid-dot meta for an AIS merge keep row. */
export function formatBankAisMergeRowMeta(input: {
  thisAccount: boolean;
  hasBankLink: boolean;
  actualsCount: number;
  activityCount: number;
  labels: {
    thisAccount: string;
    bank: string;
    actuals: (count: number) => string;
    activity: (count: number) => string;
    empty: string;
  };
}): string {
  const parts: string[] = [];
  if (input.thisAccount) parts.push(input.labels.thisAccount);
  if (input.hasBankLink) parts.push(input.labels.bank);
  if (input.actualsCount > 0) {
    parts.push(input.labels.actuals(input.actualsCount));
  }
  if (input.activityCount > 0) {
    parts.push(input.labels.activity(input.activityCount));
  }
  if (parts.length === 0) parts.push(input.labels.empty);
  return parts.join(" · ");
}

/** First cash row not already held by another Link draft. */
export function firstFreeBankAisCashId(
  cash: readonly { id: string }[],
  draft: Record<string, BankAisMapDraft>,
  exceptRowId: string,
): string | null {
  const taken = new Set(
    Object.entries(draft)
      .filter(
        ([id, item]) =>
          id !== exceptRowId && item.action === "link" && item.accountId,
      )
      .map(([, item]) => item.accountId as string),
  );
  return cash.find((account) => !taken.has(account.id))?.id ?? null;
}
