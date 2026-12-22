/**
 * Relink an existing login and plan the next connect scope.
 * Zuweisen status lives on the toolbar module. Vendor identity lives on the vendor-group module.
 */

import {
  AGGREGATION_CONNECT_SCOPES,
  AGGREGATION_EXTRA_CONNECT_SCOPES,
  type AggregationConnectScope,
  type AggregationExtraConnectScope,
  aggregationConnectScopesFromRemoteKinds,
  aggregationRemoteKindsForScope,
  inferAggregationKindFromProductName,
  parseAggregationConnectScopeList,
} from "@/lib/captain/account-aggregation/account-aggregation-shared";
import { bankAisIbanLast4 } from "@/lib/captain/bank-ais/bank-ais-import-hash-shared";
import { bankAisScopesNotOnLogin } from "@/lib/captain/bank-ais/bank-ais-last-error-shared";
import {
  accountCanAppearInBankAisMap,
  type BankAisRemoteKind,
} from "@/lib/captain/bank-ais/bank-ais-match-shared";
import type { BankAisConnectionRow } from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  bankAisGroupMayRematch,
  bankAisGroupNeedsAccountMap,
} from "@/lib/captain/bank-ais/bank-ais-toolbar-shared";
import {
  bankAisIsSameVendorGroup,
  bankAisVendorGroupAddMoreTargetId,
  listBankAisOriginSiblings,
} from "@/lib/captain/bank-ais/bank-ais-vendor-group-shared";

export function bankAisScopeAlreadyLinked(
  rows: readonly {
    status?: string | null;
    remoteKind?: BankAisRemoteKind | null;
    remoteDisplayName?: string | null;
  }[],
  scope: AggregationConnectScope,
): boolean {
  const kinds = aggregationRemoteKindsForScope(scope);
  return rows.some((row) => {
    if (row.status === "revoked") return false;
    if (row.remoteKind != null && kinds.includes(row.remoteKind)) return true;
    const inferred = inferAggregationKindFromProductName(row.remoteDisplayName);
    return inferred != null && kinds.includes(inferred);
  });
}

/** Every connect scope already present on this live login. */
export function bankAisLinkedScopes(
  rows: readonly {
    status?: string | null;
    remoteKind?: BankAisRemoteKind | null;
    remoteDisplayName?: string | null;
  }[],
): AggregationConnectScope[] {
  return AGGREGATION_CONNECT_SCOPES.filter((scope) =>
    bankAisScopeAlreadyLinked(rows, scope),
  );
}

/**
 * Silent add-scope on the same vendor login did not expose this cluster.
 * Volksbank XS2A cash + SECURITY needs a fresh FinTS import, not a no-op.
 */
export function bankAisAddScopeNeedsFreshImport(
  requested: AggregationConnectScope,
  remotes: readonly Pick<
    BankAisConnectionRow,
    "status" | "remoteKind" | "remoteDisplayName"
  >[],
): boolean {
  return !bankAisScopeAlreadyLinked(remotes, requested);
}

/** Scopes already present on a live vendor login — used for consent renew. */
export function bankAisRenewScopes(
  rows: readonly Pick<BankAisConnectionRow, "status" | "remoteKind">[],
): AggregationConnectScope[] {
  const kinds = rows
    .filter((row) => row.status !== "revoked")
    .map((row) => row.remoteKind);
  const scopes = aggregationConnectScopesFromRemoteKinds(kinds);
  return scopes.length > 0 ? scopes : ["cash"];
}

/** Scopes in this add that are not already on the login. */
export function bankAisScopesToAdd(
  requested: readonly AggregationConnectScope[],
  rows: readonly {
    status?: string | null;
    remoteKind?: BankAisRemoteKind | null;
    remoteDisplayName?: string | null;
  }[],
): AggregationConnectScope[] {
  const selected = parseAggregationConnectScopeList(requested);
  return selected.filter((scope) => !bankAisScopeAlreadyLinked(rows, scope));
}

/** Remaining one-form clusters for a linked vendor login. */
export function bankAisAddMoreScopes(
  rows: readonly {
    status?: string | null;
    remoteKind?: BankAisRemoteKind | null;
    remoteDisplayName?: string | null;
    vendorConnectionId?: string | null;
    supportedScopes?: readonly AggregationConnectScope[] | null;
    lastError?: string | null;
  }[],
): AggregationExtraConnectScope[] {
  const live = rows.filter((row) => row.status !== "revoked");
  if (live.length === 0) return [];
  if (!live.some((row) => row.vendorConnectionId?.trim())) return [];
  if (!live.some((row) => row.status === "linked")) return [];
  const closed = new Set(bankAisScopesNotOnLogin(live));
  const leftover = AGGREGATION_EXTRA_CONNECT_SCOPES.filter(
    (scope) => !bankAisScopeAlreadyLinked(live, scope) && !closed.has(scope),
  );
  const available = live.find(
    (row) => row.supportedScopes != null,
  )?.supportedScopes;
  if (available == null) return leftover;
  const allow = new Set(available);
  return leftover.filter((scope) => allow.has(scope));
}

/** Leftover clusters this Westara row can host — hide Link otherwise. */
export function bankAisAddMoreScopesForAccountType(
  accountType: string | null | undefined,
  leftover: readonly AggregationExtraConnectScope[],
): AggregationExtraConnectScope[] {
  if (leftover.length === 0) return [];
  const wanted: ReadonlySet<AggregationExtraConnectScope> =
    accountType === "bank_portfolio"
      ? new Set(["depot"])
      : accountType === "loan"
        ? new Set(["loan"])
        : accountType === "membership"
          ? new Set(["membership"])
          : accountType === "other"
            ? new Set(["loan", "membership"])
            : new Set(["cash", "card", "bausparen"]);
  return leftover.filter((scope) => wanted.has(scope));
}

/** Prefer types this row can host, then the rest at the same login. */
export function bankAisSortAddMoreScopesForAccount(
  leftover: readonly AggregationExtraConnectScope[],
  accountType?: string | null,
): AggregationExtraConnectScope[] {
  const preferred = bankAisAddMoreScopesForAccountType(accountType, leftover);
  if (preferred.length === 0) return [...leftover];
  const preferredSet = new Set(preferred);
  return [
    ...preferred,
    ...leftover.filter((scope) => !preferredSet.has(scope)),
  ];
}

function bankAisInstitutionMatchKey(
  raw: string | null | undefined,
): string | null {
  const cleaned = raw?.trim().replace(/\s+/g, " ").toLocaleLowerCase() ?? "";
  return cleaned.length > 0 ? cleaned : null;
}

function bankAisAccountAlreadyLiveLinked(
  account: {
    id: string;
    hasBankLink?: boolean | null;
    connectionStatus?: string | null;
  },
  connections: readonly Pick<BankAisConnectionRow, "accountId" | "status">[],
): boolean {
  if (account.hasBankLink) return true;
  if (
    account.connectionStatus === "connected" ||
    account.connectionStatus === "error"
  ) {
    return true;
  }
  return connections.some(
    (row) => row.status !== "revoked" && row.accountId === account.id,
  );
}

export type BankAisRelinkMode = "map" | "add-more";

export type BankAisRelinkTarget = {
  connectionId: string;
  /** Null: live login matched, nothing left to assign or import. */
  mode: BankAisRelinkMode | null;
};

/** List/hub Link — not an idle match, not a second Connect. */
export function bankAisRelinkHasAction(
  target: BankAisRelinkTarget | null,
): target is BankAisRelinkTarget & { mode: BankAisRelinkMode } {
  return target?.mode === "map" || target?.mode === "add-more";
}

/** Konto hub: Link, skip Connect on a matched login, else Connect. */
export function bankAisManualHubBankAction(
  target: BankAisRelinkTarget | null,
): "link" | "connect" | "none" {
  if (bankAisRelinkHasAction(target)) return "link";
  if (target) return "none";
  return "connect";
}

type BankAisRelinkConnection = Pick<
  BankAisConnectionRow,
  | "id"
  | "status"
  | "vendorConnectionId"
  | "requisitionId"
  | "institutionName"
  | "ibanMasked"
  | "accountId"
> & {
  providerAccountId?: string | null;
  remoteKind?: BankAisRemoteKind | null;
  remoteDisplayName?: string | null;
  lastError?: string | null;
  supportedScopes?: readonly AggregationConnectScope[] | null;
};

/**
 * Assign leftover remotes, or add types this row can host. Not a second bank.
 */
export function bankAisRelinkOffer(input: {
  accountType?: string | null;
  group: readonly BankAisRelinkConnection[];
}): BankAisRelinkMode | null {
  if (
    bankAisGroupNeedsAccountMap(input.group) ||
    bankAisGroupMayRematch(input.group)
  ) {
    return "map";
  }
  const leftover = bankAisAddMoreScopes(input.group);
  return bankAisAddMoreScopesForAccountType(input.accountType, leftover)
    .length > 0
    ? "add-more"
    : null;
}

/**
 * Manual Westara row at a bank that still has a live login — open Zuweisen
 * on that login, or Add more when the type was never imported. Not a second
 * Web Form. IBAN last-4 wins when name and IBAN pick different logins.
 */
export function bankAisRelinkTargetForManualAccount(input: {
  account: {
    id: string;
    accountType?: string | null;
    hasBankLink?: boolean | null;
    connectionStatus?: string | null;
    institutionName?: string | null;
    iban?: string | null;
    ibanLast4?: string | null;
  };
  connections: readonly BankAisRelinkConnection[];
}): BankAisRelinkTarget | null {
  if (!accountCanAppearInBankAisMap(input.account.accountType)) return null;
  if (bankAisAccountAlreadyLiveLinked(input.account, input.connections)) {
    return null;
  }
  const nameKey = bankAisInstitutionMatchKey(input.account.institutionName);
  const last4 =
    input.account.ibanLast4?.trim().toUpperCase() ||
    bankAisIbanLast4(input.account.iban);
  if (!nameKey && !last4) return null;

  const live = input.connections.filter((row) => row.status !== "revoked");
  const groups: (typeof live)[] = [];
  for (const row of live) {
    const bucket = groups.find((members) =>
      members.some((member) => bankAisIsSameVendorGroup(member, row)),
    );
    if (bucket) bucket.push(row);
    else groups.push([row]);
  }

  const candidates = groups.flatMap((group) => {
    const connectionId = bankAisVendorGroupAddMoreTargetId(group);
    if (!connectionId) return [];
    const origin = group.find((row) => row.id === connectionId);
    if (!origin) return [];
    const identityRows = [
      ...group,
      ...input.connections.filter(
        (row) =>
          row.status === "revoked" && bankAisIsSameVendorGroup(origin, row),
      ),
    ];
    const nameHit = Boolean(
      nameKey &&
        identityRows.some(
          (row) => bankAisInstitutionMatchKey(row.institutionName) === nameKey,
        ),
    );
    const ibanHit = Boolean(
      last4 &&
        identityRows.some((row) => bankAisIbanLast4(row.ibanMasked) === last4),
    );
    if (!nameHit && !ibanHit) return [];
    return [{ connectionId, nameHit, ibanHit }];
  });

  if (candidates.length === 0) return null;
  let connectionId: string | null = null;
  const byIban = candidates.filter((row) => row.ibanHit);
  if (byIban.length === 1) {
    connectionId = byIban[0]?.connectionId?.trim() ?? null;
  } else {
    const byName = candidates.filter((row) => row.nameHit);
    if (byName.length === 1) {
      connectionId = byName[0]?.connectionId?.trim() ?? null;
    } else {
      const both = candidates.filter((row) => row.ibanHit && row.nameHit);
      if (both.length === 1) {
        connectionId = both[0]?.connectionId?.trim() ?? null;
      }
    }
  }
  if (!connectionId) return null;
  const mode = bankAisRelinkOffer({
    accountType: input.account.accountType,
    group: listBankAisOriginSiblings(input.connections, connectionId, {
      includeRevokedSiblings: true,
    }),
  });
  return { connectionId, mode };
}

/** First selected cluster — cash/depot first when ticked, never an unselected cash. */
export function bankAisPlanConnectScopes(
  selected: readonly AggregationConnectScope[],
): {
  first: AggregationConnectScope | null;
  queue: AggregationConnectScope[];
} {
  const unique = parseAggregationConnectScopeList(selected);
  if (unique.length === 0) return { first: null, queue: [] };
  const first: AggregationConnectScope = unique.includes("cash")
    ? "cash"
    : unique.includes("depot")
      ? "depot"
      : (unique[0] ?? "cash");
  return { first, queue: unique.filter((scope) => scope !== first) };
}

/** Live vendor login at this catalog bank that can take add-more. */
export function bankAisLiveVendorGroupForInstitution<
  T extends Pick<
    BankAisConnectionRow,
    | "id"
    | "status"
    | "institutionId"
    | "provider"
    | "vendorConnectionId"
    | "requisitionId"
    | "remoteKind"
    | "remoteDisplayName"
    | "supportedScopes"
  >,
>(
  rows: readonly T[],
  input: { institutionId: string; provider?: string | null },
): T[] {
  const institutionId = input.institutionId.trim();
  if (!institutionId) return [];
  const wantedProvider = input.provider?.trim() || null;
  const live = rows.filter((row) => {
    if (row.status === "revoked") return false;
    if (row.institutionId.trim() !== institutionId) return false;
    if (wantedProvider && row.provider !== wantedProvider) return false;
    return true;
  });
  const originId = bankAisVendorGroupAddMoreTargetId(live);
  if (!originId) return [];
  const origin = live.find((row) => row.id === originId);
  if (!origin) return [];
  return live.filter((row) => bankAisIsSameVendorGroup(origin, row));
}

export type BankAisInstitutionConnectMode =
  | "import"
  | "add-more"
  | "already-on";

export type BankAisInstitutionConnectPlan = {
  mode: BankAisInstitutionConnectMode;
  first: AggregationConnectScope | null;
  queue: AggregationConnectScope[];
  alreadyOn: AggregationConnectScope[];
  addMoreScopes: AggregationExtraConnectScope[];
  targetConnectionId: string | null;
};

/**
 * First connect vs leftover types on an existing login.
 * Selected types already on that login are not re-imported.
 */
export function bankAisPlanInstitutionConnect(input: {
  selected: readonly AggregationConnectScope[];
  liveGroup: readonly Pick<
    BankAisConnectionRow,
    | "id"
    | "status"
    | "remoteKind"
    | "remoteDisplayName"
    | "vendorConnectionId"
    | "supportedScopes"
  >[];
}): BankAisInstitutionConnectPlan {
  const selected = parseAggregationConnectScopeList(input.selected);
  const addMoreScopes = bankAisAddMoreScopes(input.liveGroup);
  const targetConnectionId = bankAisVendorGroupAddMoreTargetId(input.liveGroup);
  if (!targetConnectionId) {
    const plan = bankAisPlanConnectScopes(selected);
    return {
      mode: "import",
      first: plan.first,
      queue: plan.queue,
      alreadyOn: [],
      addMoreScopes: [],
      targetConnectionId: null,
    };
  }
  const alreadyOn = selected.filter((scope) =>
    bankAisScopeAlreadyLinked(input.liveGroup, scope),
  );
  const leftover = selected.filter((scope) => !alreadyOn.includes(scope));
  if (leftover.length === 0) {
    return {
      mode: "already-on",
      first: null,
      queue: [],
      alreadyOn,
      addMoreScopes,
      targetConnectionId,
    };
  }
  const first: AggregationConnectScope = leftover.includes("cash")
    ? "cash"
    : leftover.includes("depot")
      ? "depot"
      : (leftover[0] ?? "card");
  return {
    mode: "add-more",
    first,
    queue: leftover.filter((scope) => scope !== first),
    alreadyOn,
    addMoreScopes,
    targetConnectionId,
  };
}

/** Selected type is already on this login — offer leftover clusters instead. */
export class BankAisAlreadyLinkedError extends Error {
  readonly code = "SCOPE_ALREADY_LINKED";
  readonly connectionId: string;
  readonly missingScopes: readonly AggregationConnectScope[];

  constructor(
    connectionId: string,
    missingScopes: readonly AggregationConnectScope[] = [],
  ) {
    super("SCOPE_ALREADY_LINKED");
    this.name = "BankAisAlreadyLinkedError";
    this.connectionId = connectionId;
    this.missingScopes = missingScopes;
  }
}
