import "server-only";

import { and, eq, inArray, ne, or, sql } from "drizzle-orm";
import { requireAccountAggregationAdapter } from "@/lib/captain/account-aggregation/account-aggregation";
import type { RemoteAccountDetails } from "@/lib/captain/account-aggregation/account-aggregation-shared";
import { normalizeBanksapiProductCode } from "@/lib/captain/account-aggregation/banksapi-map-shared";
import { finapiShouldInsertAccount } from "@/lib/captain/account-aggregation/finapi-map-shared";
import {
  buildAisCaptainAccountName,
  usableAisOwnerLabel,
} from "@/lib/captain/bank-ais/bank-ais-account-identity-shared";
import {
  listBankAisConnections,
  mapStoredBankAisConnection,
  sealAisHolderName,
} from "@/lib/captain/bank-ais/bank-ais-connection-store";
import {
  AIS_HOLEN_REMOTE_CONCURRENCY,
  mapWithConcurrency,
} from "@/lib/captain/bank-ais/bank-ais-holen-shared";
import {
  type BankAisConnectionRow,
  type BankAisRemoteKind,
  bankAisCurrenciesConflict,
  bankAisDownloadFailedMarker,
  bankAisIsSameVendorGroup,
  bankAisNormalizeCurrency,
  bankAisRemoteKindToCaptainType,
  bankAisSavingsFlagForKind,
  bankAisShouldRevokeSibling,
  matchCaptainAccountForAisRemote,
  parseBankAisRemoteKind,
  refineAggregationAccountKind,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  type BankAisTypedRemote,
  bankAisIsTypedAccount,
  listTypedAccountsForAisRemote,
} from "@/lib/captain/bank-ais/bank-ais-typed-account-shared";
import { revealRowsBookIban } from "@/lib/captain/crypto/household-envelope";
import { withServiceDb, withServiceDbTransaction } from "@/lib/db";
import { accounts, bankAisConnections } from "@/lib/db/domain-schema";
import { logger } from "@/lib/logger";

export async function fetchAisRemoteDetailsByExternalId(
  adapter: ReturnType<typeof requireAccountAggregationAdapter>,
  remotes: readonly { externalId: string }[],
  actor: { userId: string; customerIp?: string | null },
): Promise<Map<string, RemoteAccountDetails | null>> {
  const entries = await mapWithConcurrency(
    remotes,
    AIS_HOLEN_REMOTE_CONCURRENCY,
    async (remote) => {
      try {
        const details = await adapter.fetchAccountDetails(
          remote.externalId,
          actor,
        );
        return [remote.externalId, details] as const;
      } catch {
        return [remote.externalId, null] as const;
      }
    },
  );
  return new Map(entries);
}

async function listCashAccountsForAisMatch(
  userId: string,
  kind?: BankAisRemoteKind | null,
): Promise<
  Array<{
    id: string;
    name: string;
    iban: string | null;
    ibanLast4: string | null;
    nativeCurrency: string | null;
    accountType: string;
    ownerLabel: string | null;
  }>
> {
  const accountType = bankAisRemoteKindToCaptainType(kind);
  // Legacy card shells were stored as bank_cash.
  const hostTypes =
    accountType === "credit_card"
      ? (["credit_card", "bank_cash"] as const)
      : ([accountType] as const);
  const rows = await withServiceDb(async (db) =>
    db
      .select({
        id: accounts.id,
        name: accounts.name,
        householdId: accounts.householdId,
        iban: accounts.iban,
        ibanLast4: accounts.ibanLast4,
        nativeCurrency: accounts.nativeCurrency,
        accountType: accounts.accountType,
        ownerLabel: accounts.ownerLabel,
      })
      .from(accounts)
      .where(
        and(
          eq(accounts.userId, userId),
          inArray(accounts.accountType, [...hostTypes]),
        ),
      ),
  );
  return revealRowsBookIban(rows);
}

export async function findExistingCashForAisIban(
  userId: string,
  input: {
    iban: string | null;
    ibanMasked: string | null;
    currency?: string | null;
    kind?: BankAisRemoteKind | null;
    holderName?: string | null;
    displayName?: string | null;
    takenIds?: ReadonlySet<string>;
  },
): Promise<string | null> {
  const cash = await listCashAccountsForAisMatch(userId, input.kind);
  return matchCaptainAccountForAisRemote({
    cash,
    iban: input.iban,
    ibanMasked: input.ibanMasked,
    currency: input.currency,
    kind: input.kind,
    holderName: input.holderName,
    displayName: input.displayName,
    takenIds: input.takenIds,
  });
}

/**
 * The captain may have typed this account in already. Then nothing is created
 * in silence: the remote stays open and the assignment sheet asks.
 */
export async function aisRemoteMayBeTypedAccount(
  userId: string,
  remote: BankAisTypedRemote,
  takenIds?: ReadonlySet<string>,
): Promise<boolean> {
  if (remote.kind !== "cash" && remote.kind !== "savings") return false;
  try {
    const { getAccountsSettings } = await import("@/lib/captain/accounts");
    const rows = await getAccountsSettings(userId, { kind: "person", userId });
    return (
      listTypedAccountsForAisRemote({
        remote,
        accounts: rows,
        takenIds,
        ownerUserId: userId,
      }).length > 0
    );
  } catch (err) {
    // Asking once too often is better than counting money twice.
    logger.warn("bank_ais.typed_account_lookup_failed", {
      message: err instanceof Error ? err.message : "unknown",
    });
    return true;
  }
}

/**
 * A typed account takes its balance from the bank once linked. The sync only
 * fills it in its own currency, so a bank account in other money is refused.
 * EUR is what the adapters report when the bank names no currency.
 */
export async function assertTypedLinkCurrencies(
  userId: string,
  links: readonly {
    row: Pick<
      BankAisConnectionRow,
      "provider" | "providerAccountId" | "remoteKind" | "remoteDisplayName"
    >;
    accountId: string;
  }[],
): Promise<void> {
  const money = links.filter(({ row }) => {
    const kind = refineAggregationAccountKind(
      row.remoteKind,
      row.remoteDisplayName,
    );
    return (kind === "cash" || kind === "savings") && row.providerAccountId;
  });
  if (money.length === 0) return;
  const { getAccountsSettings } = await import("@/lib/captain/accounts");
  const accountRows = await getAccountsSettings(userId, {
    kind: "person",
    userId,
  });
  await mapWithConcurrency(
    money,
    AIS_HOLEN_REMOTE_CONCURRENCY,
    async ({ row, accountId }) => {
      const account = accountRows.find((entry) => entry.id === accountId);
      if (!account || !bankAisIsTypedAccount(account)) return;
      let currency: string | null = null;
      try {
        const details = await requireAccountAggregationAdapter(
          row.provider,
        ).fetchAccountDetails(row.providerAccountId as string, { userId });
        currency = bankAisNormalizeCurrency(details?.currency);
      } catch {
        // The bank does not answer: the captain's own choice stands.
        return;
      }
      if (
        currency !== "EUR" &&
        bankAisCurrenciesConflict(currency, account.nativeCurrency)
      ) {
        throw new Error("AIS_ACCOUNT_CURRENCY_MISMATCH");
      }
    },
  );
}

export async function ensureCaptainCashAccountForAis(
  userId: string,
  input: {
    institutionName: string | null;
    institutionId: string;
    /** FinAPI accountName — Giro / Tagesgeld. Never overwrites an existing row. */
    displayName?: string | null;
    /** FinAPI accountHolderName — Inhaber. Empty-only. */
    ownerLabel?: string | null;
    kind?: BankAisRemoteKind | null;
    /** Full IBAN when details API returns it — enables import match. */
    iban: string | null;
    ibanMasked: string | null;
    currency: string;
    index: number;
    takenIds?: ReadonlySet<string>;
  },
): Promise<string> {
  const existingId = await findExistingCashForAisIban(userId, {
    iban: input.iban,
    ibanMasked: input.ibanMasked,
    currency: input.currency,
    holderName: input.ownerLabel,
    displayName: input.displayName,
    kind: input.kind,
    takenIds: input.takenIds,
  });
  if (existingId) return existingId;

  const { createAccountSettings, updateAccountSettings } = await import(
    "@/lib/captain/accounts"
  );
  const cash = await listCashAccountsForAisMatch(userId, input.kind);
  const name = buildAisCaptainAccountName({
    displayName: input.displayName,
    institutionName: input.institutionName,
    institutionId: input.institutionId,
    iban: input.iban,
    ibanMasked: input.ibanMasked,
    ownerLabel: input.ownerLabel,
    index: input.index,
    takenNames: cash.map((row) => row.name),
  });

  // Create first without IBAN so a bad provider value never aborts account bootstrap.
  const savingsAccount = bankAisSavingsFlagForKind(input.kind);
  const created = await createAccountSettings(userId, {
    name,
    accountType: bankAisRemoteKindToCaptainType(input.kind),
    nativeCurrency: input.currency || "EUR",
    institutionName: input.institutionName?.trim() || null,
    ownerLabel: usableAisOwnerLabel(input.ownerLabel),
    ...(savingsAccount ? { savingsAccount } : {}),
  });

  // Best-effort last4 for bank-import match (validated in updateAccountSettings).
  if (input.iban) {
    try {
      await updateAccountSettings(userId, created.id, { iban: input.iban });
    } catch {
      // invalid provider IBAN — AIS row still keeps masked form
    }
  }

  return created.id;
}

/**
 * After a Web Form update (renew or add-depot), insert remotes the bank
 * just exposed that we do not already store on this vendor login.
 */
export async function insertMissingAisRemotes(input: {
  userId: string;
  origin: BankAisConnectionRow;
  vendorRef: string;
  actor: { userId: string };
}): Promise<BankAisConnectionRow[]> {
  const adapter = requireAccountAggregationAdapter(input.origin.provider);
  const remotes = await adapter.listAccounts(input.vendorRef, input.actor);
  if (remotes.length === 0) return [input.origin];

  const group = (
    await listBankAisConnections(input.userId, { kind: "me" })
  ).filter(
    (row) =>
      row.status !== "revoked" && bankAisIsSameVendorGroup(input.origin, row),
  );
  const known = new Set(
    group
      .map((row) => row.providerAccountId?.trim())
      .filter((id): id is string => Boolean(id)),
  );

  const results: BankAisConnectionRow[] = [...group];
  const unknown = remotes.filter(
    (remote) =>
      !known.has(remote.externalId) &&
      finapiShouldInsertAccount(remote.downloadStatus),
  );
  for (const remote of remotes) {
    if (!remote.downloadStatus) continue;
    logger.info("finapi.account_download", {
      accountRef: remote.externalId.slice(0, 12),
      status: remote.downloadStatus,
    });
  }
  const detailsById = await fetchAisRemoteDetailsByExternalId(
    adapter,
    unknown,
    input.actor,
  );
  for (const remote of unknown) {
    let ibanMasked = remote.ibanMasked;
    let displayName = remote.displayName;
    let remoteKind = parseBankAisRemoteKind(remote.kind) ?? remote.kind;
    let holderName = usableAisOwnerLabel(remote.accountHolderName);
    let remoteProductCode = normalizeBanksapiProductCode(remote.productCode);
    const details = detailsById.get(remote.externalId) ?? null;
    if (details) {
      ibanMasked = details.ibanMasked ?? ibanMasked;
      if (details.displayName) displayName = details.displayName;
      if (details.kind) remoteKind = details.kind;
      holderName = usableAisOwnerLabel(details.accountHolderName) ?? holderName;
      remoteProductCode =
        normalizeBanksapiProductCode(details.productCode) ?? remoteProductCode;
    }
    remoteKind = refineAggregationAccountKind(remoteKind, displayName);
    const downloadStatus = details?.downloadStatus ?? remote.downloadStatus;
    if (!finapiShouldInsertAccount(downloadStatus)) continue;
    const inserted = await insertLinkedConnection(input.userId, {
      base: {
        ...input.origin,
        requisitionId: input.vendorRef,
        vendorConnectionId: input.vendorRef,
      },
      providerAccountId: remote.externalId,
      ibanMasked,
      remoteKind,
      remoteProductCode,
      remoteDisplayName: displayName,
      remoteHolderName: holderName ?? "",
      accountId: null,
      lastError:
        downloadStatus === "download_failed"
          ? bankAisDownloadFailedMarker(remote.externalId)
          : null,
    });
    known.add(remote.externalId);
    results.push(inserted);
  }
  return results;
}

export async function insertLinkedConnection(
  userId: string,
  input: {
    base: BankAisConnectionRow;
    providerAccountId: string;
    ibanMasked: string | null;
    remoteKind?: BankAisRemoteKind | null;
    remoteProductCode?: string | null;
    remoteDisplayName?: string | null;
    remoteHolderName?: string | null;
    accountId: string | null;
    lastError?: string | null;
  },
): Promise<BankAisConnectionRow> {
  const remoteHolderName = await sealAisHolderName(
    userId,
    input.remoteHolderName,
  );
  return withServiceDbTransaction(async (db) => {
    // Skip if already inserted (idempotent complete)
    const vendorId = input.base.vendorConnectionId?.trim() || null;
    const sameLogin = vendorId
      ? or(
          eq(bankAisConnections.requisitionId, input.base.requisitionId),
          eq(bankAisConnections.vendorConnectionId, vendorId),
        )
      : eq(bankAisConnections.requisitionId, input.base.requisitionId);
    const [dup] = await db
      .select()
      .from(bankAisConnections)
      .where(
        and(
          eq(bankAisConnections.userId, userId),
          eq(bankAisConnections.providerAccountId, input.providerAccountId),
          sameLogin,
        ),
      )
      .limit(1);
    if (dup) return mapStoredBankAisConnection(dup);

    const [row] = await db
      .insert(bankAisConnections)
      .values({
        userId,
        accountId: input.accountId,
        provider: input.base.provider,
        institutionId: input.base.institutionId,
        institutionName: input.base.institutionName,
        institutionLogoUrl: input.base.institutionLogoUrl,
        requisitionId: input.base.requisitionId,
        vendorConnectionId: input.base.vendorConnectionId,
        providerAccountId: input.providerAccountId,
        ibanMasked: input.ibanMasked,
        remoteKind: input.remoteKind ?? null,
        remoteProductCode: input.remoteProductCode ?? null,
        remoteDisplayName: input.remoteDisplayName?.trim() || null,
        remoteHolderName,
        status: "linked",
        lastError: input.lastError ?? null,
        accessExpiresAt: input.base.accessExpiresAt
          ? new Date(input.base.accessExpiresAt)
          : null,
      })
      .returning();
    if (!row) throw new Error("CONNECTION_INSERT_FAILED");
    return mapStoredBankAisConnection(row);
  });
}

/**
 * After a successful link, drop leftover pending/old rows on the same
 * Captain account without flipping the hub back to disconnected.
 */
export async function revokeSiblingAisConnections(
  userId: string,
  accountId: string,
  keepConnectionId: string,
  extraKeepIds?: ReadonlySet<string>,
): Promise<void> {
  await withServiceDbTransaction(async (db) => {
    const [keep] = await db
      .select({
        providerAccountId: bankAisConnections.providerAccountId,
      })
      .from(bankAisConnections)
      .where(eq(bankAisConnections.id, keepConnectionId))
      .limit(1);
    const rows = await db
      .select({
        id: bankAisConnections.id,
        status: bankAisConnections.status,
        providerAccountId: bankAisConnections.providerAccountId,
      })
      .from(bankAisConnections)
      .where(
        and(
          eq(bankAisConnections.userId, userId),
          eq(bankAisConnections.accountId, accountId),
          ne(bankAisConnections.id, keepConnectionId),
        ),
      );
    const revokeIds = rows
      .filter(
        (row) =>
          !extraKeepIds?.has(row.id) &&
          bankAisShouldRevokeSibling({
            status: row.status,
            providerAccountId: row.providerAccountId,
            keepProviderAccountId: keep?.providerAccountId,
          }),
      )
      .map((row) => row.id);
    for (const id of revokeIds) {
      await db
        .update(bankAisConnections)
        .set({
          status: "revoked",
          lastError: null,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(bankAisConnections.userId, userId),
            eq(bankAisConnections.id, id),
          ),
        );
    }
  });
}

/**
 * One drop account, through the deduping merge. Many-account merges are refused.
 * The old path moved every booking without pairing.
 */

export async function markBankAisConnectionsRevoked(
  userId: string,
  ids: readonly string[],
  options?: { disconnectScheduledAt?: Date | null },
): Promise<void> {
  if (ids.length === 0) return;
  await withServiceDbTransaction(async (db) => {
    await db
      .update(bankAisConnections)
      .set({
        ...(options?.disconnectScheduledAt !== undefined
          ? {
              disconnectRestoreStatus: sql`case when ${bankAisConnections.status} = 'revoked' then ${bankAisConnections.disconnectRestoreStatus} else ${bankAisConnections.status} end`,
              disconnectScheduledAt: options.disconnectScheduledAt,
            }
          : { lastError: null }),
        status: "revoked",
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(bankAisConnections.userId, userId),
          inArray(bankAisConnections.id, [...ids]),
        ),
      );
  });
}
