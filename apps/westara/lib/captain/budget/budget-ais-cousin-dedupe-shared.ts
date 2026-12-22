/**
 * Group cash AIS Istwerte that are the same vendor booking under different
 * importHash shapes (`PA:` vs last-4 vs unscoped), plus content-hash leftovers
 * on the same account/day/amount once a vendor-id row exists.
 */

import { isBankCsvImportHash } from "@/lib/captain/ai/bank-csv-types-shared";
import {
  BANK_AIS_PROVIDER_ACCOUNT_HASH_PREFIX,
  bankAisCashCousinGroupKey,
  bankAisCashRemoteKey,
  isBankAisContentImportHash,
  isBankAisImportHash,
  parseBankAisCashImportHash,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  budgetActualsBookingPayeeText,
  budgetActualsPayeesLookLikeSameBooking,
  budgetActualsSoftIdentityKey,
} from "@/lib/captain/budget/budget-actuals-identity-shared";
import { preferImportedTwin } from "@/lib/captain/budget/budget-reconcile-shared";
import { budgetTransactionOccupiesImportSkipSlot } from "@/lib/captain/budget/budget-split-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";

export type BudgetAisCashCousinDedupeGroup = {
  keep: BudgetTransactionRow;
  drop: BudgetTransactionRow[];
  groupKey: string;
};

function bankAisPaIdFromAccountKey(accountKey: string | null): string | null {
  const key = accountKey?.trim().toUpperCase() ?? "";
  if (!key.startsWith(BANK_AIS_PROVIDER_ACCOUNT_HASH_PREFIX)) return null;
  const id = key.slice(BANK_AIS_PROVIDER_ACCOUNT_HASH_PREFIX.length).trim();
  return id || null;
}

type AisDedupeBucket = {
  key: string;
  members: BudgetTransactionRow[];
  provider: string;
  vendorTxId: string;
  paId: string | null;
};

export function listBudgetAisCashCousinDedupeGroups(
  rows: readonly BudgetTransactionRow[],
): BudgetAisCashCousinDedupeGroup[] {
  const byKey = new Map<string, AisDedupeBucket>();
  for (const row of rows) {
    if (!budgetTransactionOccupiesImportSkipSlot(row)) continue;
    if (!isBankAisImportHash(row.importHash) || row.cleared) continue;
    const parsed = parseBankAisCashImportHash(row.importHash);
    if (!parsed) continue;
    const paId = bankAisPaIdFromAccountKey(parsed.accountKey);
    const key = paId
      ? `pa:${parsed.provider}:${paId}:${parsed.vendorTxId}`
      : `legacy:${parsed.provider}:${parsed.vendorTxId}`;
    const bucket = byKey.get(key);
    if (bucket) {
      bucket.members.push(row);
      continue;
    }
    byKey.set(key, {
      key,
      members: [row],
      provider: parsed.provider,
      vendorTxId: parsed.vendorTxId,
      paId,
    });
  }

  for (const bucket of [...byKey.values()]) {
    if (bucket.paId) continue;
    const paMatches = [...byKey.values()].filter(
      (other) =>
        Boolean(other.paId) &&
        other.provider === bucket.provider &&
        other.vendorTxId === bucket.vendorTxId,
    );
    if (paMatches.length !== 1) continue;
    const paBucket = paMatches[0];
    if (!paBucket) continue;
    paBucket.members.push(...bucket.members);
    byKey.delete(bucket.key);
  }

  const groups: BudgetAisCashCousinDedupeGroup[] = [];
  for (const bucket of byKey.values()) {
    const members = bucket.members;
    if (members.length < 2) continue;
    let keep = members[0];
    if (!keep) continue;
    for (let i = 1; i < members.length; i++) {
      const next = members[i];
      if (!next) continue;
      keep = preferImportedTwin(keep, next).keep;
    }
    const drop = members.filter((row) => row.id !== keep.id);
    if (drop.length === 0) continue;
    groups.push({ keep, drop, groupKey: bucket.key });
  }

  const dropped = new Set<string>();
  for (const group of groups) {
    for (const row of group.drop) dropped.add(row.id);
  }

  const byIdentity = new Map<string, BudgetTransactionRow[]>();
  for (const row of rows) {
    if (
      dropped.has(row.id) ||
      !budgetTransactionOccupiesImportSkipSlot(row) ||
      !isBankAisImportHash(row.importHash) ||
      row.cleared
    ) {
      continue;
    }
    const ident = budgetActualsSoftIdentityKey(row);
    if (!ident) continue;
    const list = byIdentity.get(ident) ?? [];
    list.push(row);
    byIdentity.set(ident, list);
  }

  for (const [ident, members] of byIdentity) {
    const vendor = members.filter((row) =>
      Boolean(bankAisCashCousinGroupKey(row.importHash)),
    );
    const content = members.filter((row) =>
      isBankAisContentImportHash(row.importHash),
    );
    if (vendor.length === 0 || content.length === 0) continue;
    let keep = vendor[0];
    if (!keep) continue;
    for (let i = 1; i < vendor.length; i++) {
      const next = vendor[i];
      if (!next) continue;
      keep = preferImportedTwin(keep, next).keep;
    }
    const existing = groups.find((group) => group.keep.id === keep.id);
    if (existing) {
      existing.drop.push(...content);
      continue;
    }
    groups.push({
      keep,
      drop: content,
      groupKey: `content:${ident}`,
    });
  }

  const remintDropped = new Set(dropped);
  for (const group of groups) {
    for (const row of group.drop) remintDropped.add(row.id);
  }

  const remintByIdentity = new Map<string, BudgetTransactionRow[]>();
  for (const row of rows) {
    if (
      remintDropped.has(row.id) ||
      !budgetTransactionOccupiesImportSkipSlot(row) ||
      !isBankAisImportHash(row.importHash) ||
      isBankAisContentImportHash(row.importHash) ||
      row.cleared
    ) {
      continue;
    }
    const remote = bankAisCashRemoteKey(row.importHash);
    if (!remote) continue;
    const ident = budgetActualsSoftIdentityKey(row);
    if (!ident) continue;
    const list = remintByIdentity.get(ident) ?? [];
    list.push(row);
    remintByIdentity.set(ident, list);
  }

  for (const [ident, members] of remintByIdentity) {
    const partitions = new Map<string, BudgetTransactionRow[]>();
    for (const row of members) {
      const remote = bankAisCashRemoteKey(row.importHash);
      if (!remote) continue;
      const list = partitions.get(remote) ?? [];
      list.push(row);
      partitions.set(remote, list);
    }
    if (partitions.size < 2) continue;

    let keepRemote: string | null = null;
    let keepPartition: BudgetTransactionRow[] = [];
    for (const [remote, list] of partitions) {
      const latest = list.reduce((a, b) =>
        a.createdAt >= b.createdAt ? a : b,
      );
      const keepLatest = keepPartition[0]
        ? keepPartition.reduce((a, b) => (a.createdAt >= b.createdAt ? a : b))
        : null;
      if (!keepLatest || latest.createdAt >= keepLatest.createdAt) {
        keepRemote = remote;
        keepPartition = list;
      }
    }
    if (!keepRemote || keepPartition.length === 0) continue;

    const drop: BudgetTransactionRow[] = [];
    for (const [remote, list] of partitions) {
      if (remote === keepRemote) continue;
      for (const row of list) {
        const matchesKeep = keepPartition.some((keepRow) =>
          budgetActualsPayeesLookLikeSameBooking(
            budgetActualsBookingPayeeText(keepRow),
            budgetActualsBookingPayeeText(row),
          ),
        );
        if (matchesKeep) drop.push(row);
      }
    }
    if (drop.length === 0) continue;

    let keep = keepPartition[0];
    if (!keep) continue;
    for (let i = 1; i < keepPartition.length; i++) {
      const next = keepPartition[i];
      if (!next) continue;
      keep = preferImportedTwin(keep, next).keep;
    }
    groups.push({
      keep,
      drop,
      groupKey: `remint:${ident}`,
    });
  }

  const healDropped = new Set(remintDropped);
  for (const group of groups) {
    for (const row of group.drop) healDropped.add(row.id);
  }

  const byHealIdentity = new Map<string, BudgetTransactionRow[]>();
  for (const row of rows) {
    if (healDropped.has(row.id) || row.cleared) continue;
    const ident = budgetActualsSoftIdentityKey(row);
    if (!ident) continue;
    const list = byHealIdentity.get(ident) ?? [];
    list.push(row);
    byHealIdentity.set(ident, list);
  }

  for (const [ident, members] of byHealIdentity) {
    if (members.length < 2) continue;
    const ais = members.filter((row) => isBankAisImportHash(row.importHash));
    const csv = members.filter((row) => isBankCsvImportHash(row.importHash));
    if (ais.length > 0 && csv.length > 0) {
      let keep = ais[0];
      if (!keep) continue;
      for (let i = 1; i < ais.length; i++) {
        const next = ais[i];
        if (!next) continue;
        keep = preferImportedTwin(keep, next).keep;
      }
      groups.push({
        keep,
        drop: csv,
        groupKey: `csv:${ident}`,
      });
      for (const row of csv) healDropped.add(row.id);
    }
  }

  const leftoverByIdentity = new Map<string, BudgetTransactionRow[]>();
  for (const row of rows) {
    if (
      healDropped.has(row.id) ||
      row.cleared ||
      !isBankAisImportHash(row.importHash)
    ) {
      continue;
    }
    const ident = budgetActualsSoftIdentityKey(row);
    if (!ident) continue;
    const list = leftoverByIdentity.get(ident) ?? [];
    list.push(row);
    leftoverByIdentity.set(ident, list);
  }

  for (const [ident, members] of leftoverByIdentity) {
    if (members.length < 2) continue;
    const byRemotePayee = new Map<string, BudgetTransactionRow[]>();
    for (const row of members) {
      const remote = bankAisCashRemoteKey(row.importHash) ?? "none";
      const payeeKey = foldPayeeKey(budgetActualsBookingPayeeText(row));
      const key = `${remote}|${payeeKey}`;
      if (!payeeKey) continue;
      const list = byRemotePayee.get(key) ?? [];
      list.push(row);
      byRemotePayee.set(key, list);
    }
    for (const [remotePayeeKey, copies] of byRemotePayee) {
      const payeeKey = remotePayeeKey.slice(remotePayeeKey.indexOf("|") + 1);
      if (copies.length < 2) continue;
      if (copies.length === 2 && payeeKey.length < 40) continue;
      let keep = copies[0];
      if (!keep) continue;
      for (let i = 1; i < copies.length; i++) {
        const next = copies[i];
        if (!next) continue;
        keep = preferImportedTwin(keep, next).keep;
      }
      const drop = copies.filter((row) => row.id !== keep.id);
      if (drop.length === 0) continue;
      groups.push({
        keep,
        drop,
        groupKey: `replay:${ident}:${payeeKey.slice(0, 40)}`,
      });
    }
  }

  const crossDropped = new Set(healDropped);
  for (const group of groups) {
    for (const row of group.drop) crossDropped.add(row.id);
  }

  const byEconomic = new Map<string, BudgetTransactionRow[]>();
  for (const row of rows) {
    if (
      crossDropped.has(row.id) ||
      row.cleared ||
      !isBankAisImportHash(row.importHash)
    ) {
      continue;
    }
    const date = row.date.trim();
    const amount = Math.abs(Number(row.amount));
    if (!date || !Number.isFinite(amount)) continue;
    const key = `${date}|${amount.toFixed(2)}|${row.flow}`;
    const list = byEconomic.get(key) ?? [];
    list.push(row);
    byEconomic.set(key, list);
  }

  for (const [econ, members] of byEconomic) {
    const accounts = new Set(
      members.map((row) => row.accountId?.trim()).filter(Boolean),
    );
    if (accounts.size < 2) continue;
    const used = new Set<string>();
    for (let i = 0; i < members.length; i++) {
      const left = members[i];
      if (!left || used.has(left.id)) continue;
      const twins = [left];
      for (let j = i + 1; j < members.length; j++) {
        const right = members[j];
        if (!right || used.has(right.id)) continue;
        if (left.accountId?.trim() === right.accountId?.trim()) continue;
        const parsedLeft = parseBankAisCashImportHash(left.importHash);
        const parsedRight = parseBankAisCashImportHash(right.importHash);
        if (
          parsedLeft?.vendorTxId &&
          parsedLeft.vendorTxId === parsedRight?.vendorTxId
        ) {
          continue;
        }
        const createdGapMs = Math.abs(
          Date.parse(left.createdAt) - Date.parse(right.createdAt),
        );
        if (
          !Number.isFinite(createdGapMs) ||
          createdGapMs < 12 * 60 * 60 * 1000
        ) {
          continue;
        }
        if (
          !budgetActualsPayeesLookLikeSameBooking(
            budgetActualsBookingPayeeText(left),
            budgetActualsBookingPayeeText(right),
          )
        ) {
          continue;
        }
        twins.push(right);
      }
      if (twins.length < 2) continue;
      let keep = twins[0];
      if (!keep) continue;
      for (let t = 1; t < twins.length; t++) {
        const next = twins[t];
        if (!next) continue;
        keep = preferImportedTwin(keep, next).keep;
      }
      const drop = twins.filter((row) => row.id !== keep.id);
      for (const row of twins) used.add(row.id);
      if (drop.length === 0) continue;
      groups.push({
        keep,
        drop,
        groupKey: `cross-account:${econ}:${keep.id}`,
      });
    }
  }

  return groups;
}

function foldPayeeKey(value: string): string {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

export function collectBudgetAisCashCousinDropIds(
  groups: readonly BudgetAisCashCousinDedupeGroup[],
): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const group of groups) {
    for (const row of group.drop) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      ids.push(row.id);
    }
  }
  return ids;
}
