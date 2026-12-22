/**
 * Connect topology for Ops — kinds + login counts, optional short brand.
 * No IBANs, holders, amounts, or legal-entity strings.
 */

import { AGGREGATION_ACCOUNT_KINDS } from "@/lib/captain/account-aggregation/account-aggregation-shared";
import { bankAisDisplayBankName } from "@/lib/captain/bank-ais/bank-ais-display-name-shared";
import {
  type BankAisConnectionStatus,
  type BankAisRemoteKind,
  type BankAisVendorGroup,
  type BankAisVendorGroupRow,
  hideSupersededBankAisVendorGroups,
  parseBankAisRemoteKind,
} from "@/lib/captain/bank-ais/bank-ais-shared";

/** Operator English labels for persisted `remote_kind`. */
export const OPS_CONNECT_KIND_LABELS: Record<BankAisRemoteKind, string> = {
  cash: "Cash",
  savings: "Savings",
  bausparen: "Bausparen",
  card: "Card",
  depot: "Depot",
  loan: "Loan",
  membership: "Membership",
  unknown: "Unclassified",
};

export type OpsConnectKindCount = {
  kind: BankAisRemoteKind;
  label: string;
  count: number;
};

export type OpsTenantConnectLogin = {
  brand: string;
  kinds: string[];
  status: Exclude<BankAisConnectionStatus, "revoked">;
};

/** Anonymous GTM / Pulse grain — household counts, never user ids. */
export type OpsConnectActivationCounts = {
  householdsWithAis: number;
  householdsWithDepot: number;
  householdsWithMultiLogin: number;
  etoroHouseholds: number;
  ibkrHouseholds: number;
  wealthapiHouseholds: number;
};

export function emptyOpsConnectActivationCounts(): OpsConnectActivationCounts {
  return {
    householdsWithAis: 0,
    householdsWithDepot: 0,
    householdsWithMultiLogin: 0,
    etoroHouseholds: 0,
    ibkrHouseholds: 0,
    wealthapiHouseholds: 0,
  };
}

export function opsConnectKindLabel(kind: string | null | undefined): string {
  const parsed = parseBankAisRemoteKind(kind);
  if (!parsed) return "Other";
  return OPS_CONNECT_KIND_LABELS[parsed];
}

export function kindCountsFromGrouped(
  rows: readonly { remoteKind?: string | null; n: number }[],
): OpsConnectKindCount[] {
  const counts = new Map<BankAisRemoteKind, number>();
  for (const row of rows) {
    const kind = parseBankAisRemoteKind(row.remoteKind);
    if (!kind || row.n <= 0) continue;
    counts.set(kind, (counts.get(kind) ?? 0) + row.n);
  }
  return AGGREGATION_ACCOUNT_KINDS.flatMap((kind) => {
    const count = counts.get(kind) ?? 0;
    if (count <= 0) return [];
    return [{ kind, label: OPS_CONNECT_KIND_LABELS[kind], count }];
  });
}

export function tallyOpsConnectKinds(
  remotes: readonly { remoteKind?: string | null; status?: string | null }[],
): OpsConnectKindCount[] {
  const counts = new Map<BankAisRemoteKind, number>();
  for (const row of remotes) {
    if (row.status === "revoked") continue;
    const kind = parseBankAisRemoteKind(row.remoteKind);
    if (!kind) continue;
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  return AGGREGATION_ACCOUNT_KINDS.flatMap((kind) => {
    const count = counts.get(kind) ?? 0;
    if (count <= 0) return [];
    return [{ kind, label: OPS_CONNECT_KIND_LABELS[kind], count }];
  });
}

export function formatOpsConnectKindsLine(
  kinds: readonly OpsConnectKindCount[],
): string | null {
  if (kinds.length === 0) return null;
  return kinds.map((row) => `${row.label} ${row.count}`).join(" · ");
}

const LOGIN_STATUS_RANK: Record<
  Exclude<BankAisConnectionStatus, "revoked">,
  number
> = {
  error: 0,
  expired: 1,
  pending: 2,
  linked: 3,
};

export function pickOpsConnectLoginStatus(
  statuses: readonly string[],
): Exclude<BankAisConnectionStatus, "revoked"> {
  let best: Exclude<BankAisConnectionStatus, "revoked"> = "linked";
  let bestRank = LOGIN_STATUS_RANK.linked;
  for (const raw of statuses) {
    if (raw === "revoked") continue;
    if (raw === "error" || raw === "expired" || raw === "pending") {
      const rank = LOGIN_STATUS_RANK[raw];
      if (rank < bestRank) {
        best = raw;
        bestRank = rank;
      }
    }
  }
  return best;
}

export function opsConnectLoginKey(
  row: Pick<
    BankAisVendorGroupRow,
    "vendorConnectionId" | "requisitionId" | "id"
  >,
): string {
  return (
    row.vendorConnectionId?.trim() || row.requisitionId?.trim() || row.id.trim()
  );
}

export function buildOpsTenantConnectLogins<T extends BankAisVendorGroupRow>(
  groups: readonly BankAisVendorGroup<T>[],
): OpsTenantConnectLogin[] {
  const visible = hideSupersededBankAisVendorGroups(groups);
  return visible.map((group) => {
    const short =
      bankAisDisplayBankName(group.institutionName).short.trim() || "Bank";
    const kinds = [
      ...new Set(
        group.connections.flatMap((row) => {
          const label = parseBankAisRemoteKind(row.remoteKind);
          return label ? [OPS_CONNECT_KIND_LABELS[label]] : [];
        }),
      ),
    ];
    return {
      brand: short,
      kinds,
      status: pickOpsConnectLoginStatus(
        group.connections.map((row) => row.status),
      ),
    };
  });
}

export function formatOpsTenantConnectLoginLine(
  login: OpsTenantConnectLogin,
): string {
  const kinds = login.kinds.length > 0 ? login.kinds.join(" · ") : null;
  return [login.brand, kinds, login.status].filter(Boolean).join(" · ");
}

export function formatOpsConnectActivationLine(
  counts: OpsConnectActivationCounts,
): string | null {
  const parts: string[] = [];
  if (counts.householdsWithAis > 0) {
    parts.push(`${counts.householdsWithAis} AIS`);
  }
  if (counts.householdsWithDepot > 0) {
    parts.push(`${counts.householdsWithDepot} depot`);
  }
  if (counts.householdsWithMultiLogin > 0) {
    parts.push(`${counts.householdsWithMultiLogin} multi-login`);
  }
  if (counts.etoroHouseholds > 0) {
    parts.push(`${counts.etoroHouseholds} eToro`);
  }
  if (counts.ibkrHouseholds > 0) {
    parts.push(`${counts.ibkrHouseholds} IBKR`);
  }
  if (counts.wealthapiHouseholds > 0) {
    parts.push(`${counts.wealthapiHouseholds} WealthAPI`);
  }
  if (parts.length === 0) return null;
  return parts.join(" · ");
}
