/**
 * Pure depot-target selection & payload builders for broker connectors
 * (eToro, IBKR, WealthAPI). No React / DB / server-only.
 */

import { normalizeAccountNativeCurrency } from "@/lib/captain/accounts/account-currency-shared";
import { slugifyAccountName } from "@/lib/captain/accounts/accounts-settings-shared";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";

export type BrokerDepotOccupiedKey =
  | "hasEtoroConnect"
  | "hasIbkrConnect"
  | "hasWealthapiConnect";

export type BrokerDepotCandidate = {
  id: string;
  name: string;
  accountType: string;
  institutionName?: string | null;
  nativeCurrency?: string | null;
  ownerLabel?: string | null;
  statementBook?: boolean;
  hasEtoroConnect?: boolean;
  hasIbkrConnect?: boolean;
  hasWealthapiConnect?: boolean;
};

export type BrokerDepotTargetSelection =
  | {
      mode: "existing";
      accountId: string;
      name: string;
      nativeCurrency: string;
    }
  | {
      mode: "create";
      name: string;
      nativeCurrency: string;
      ownerLabel: string;
      institutionName: string;
    };

export const BROKER_DEPOT_CREATE_OPTION = "__create__";

export function isEligibleBrokerDepot(
  row: BrokerDepotCandidate,
  occupiedKey: BrokerDepotOccupiedKey,
): boolean {
  return (
    row.accountType === "bank_portfolio" &&
    row.statementBook !== true &&
    row[occupiedKey] !== true
  );
}

export function filterEligibleBrokerDepots(
  accounts: readonly BrokerDepotCandidate[],
  occupiedKey: BrokerDepotOccupiedKey,
): BrokerDepotCandidate[] {
  return accounts.filter((row) => isEligibleBrokerDepot(row, occupiedKey));
}

export function findMatchingBrokerDepot(
  depots: readonly BrokerDepotCandidate[],
  brokerKeywords: readonly string[],
): BrokerDepotCandidate | null {
  const needles = brokerKeywords
    .map((word) => word.trim().toLowerCase())
    .filter((word) => word.length > 0);
  if (needles.length === 0) return null;
  for (const row of depots) {
    const haystack = `${row.name} ${row.institutionName ?? ""}`.toLowerCase();
    if (needles.some((needle) => haystack.includes(needle))) {
      return row;
    }
  }
  return null;
}

export function defaultNewBrokerDepotName(
  allAccounts: readonly Pick<BrokerDepotCandidate, "name">[],
  brokerName: string,
): string {
  const base = brokerName.trim() || "Depot";
  const taken = new Set(
    allAccounts.map((row) => row.name.trim().toLowerCase()),
  );
  if (!taken.has(base.toLowerCase())) return base;
  const withDepot = `${base} Depot`;
  if (!taken.has(withDepot.toLowerCase())) return withDepot;
  for (let n = 2; n <= 99; n += 1) {
    const candidate = `${base} ${n}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
  return `${base} Depot`;
}

export function buildCreateBrokerDepotSelection(input: {
  allAccounts?: readonly Pick<BrokerDepotCandidate, "name">[];
  brokerName: string;
  defaultCurrency?: string;
}): Extract<BrokerDepotTargetSelection, { mode: "create" }> {
  const currency = normalizeAccountNativeCurrency(
    "bank_portfolio",
    input.defaultCurrency,
    DEFAULT_PORTFOLIO_BASE,
  );
  return {
    mode: "create",
    name: defaultNewBrokerDepotName(input.allAccounts ?? [], input.brokerName),
    nativeCurrency: currency,
    ownerLabel: "",
    institutionName: input.brokerName.trim(),
  };
}

export function buildInitialBrokerDepotTarget(input: {
  allAccounts: readonly BrokerDepotCandidate[];
  occupiedKey: BrokerDepotOccupiedKey;
  brokerName: string;
  brokerKeywords: readonly string[];
  defaultCurrency?: string;
}): {
  candidates: BrokerDepotCandidate[];
  selection: BrokerDepotTargetSelection;
} {
  const candidates = filterEligibleBrokerDepots(
    input.allAccounts,
    input.occupiedKey,
  );
  const matched = findMatchingBrokerDepot(candidates, input.brokerKeywords);
  if (matched) {
    return {
      candidates,
      selection: {
        mode: "existing",
        accountId: matched.id,
        name: matched.name,
        nativeCurrency: normalizeAccountNativeCurrency(
          "bank_portfolio",
          matched.nativeCurrency,
          DEFAULT_PORTFOLIO_BASE,
        ),
      },
    };
  }
  return {
    candidates,
    selection: buildCreateBrokerDepotSelection({
      allAccounts: input.allAccounts,
      brokerName: input.brokerName,
      defaultCurrency: input.defaultCurrency,
    }),
  };
}

export function isBrokerDepotSelectionValid(
  selection: BrokerDepotTargetSelection,
): boolean {
  if (selection.mode === "existing") {
    return selection.accountId.trim().length > 0;
  }
  const trimmed = selection.name.trim();
  return trimmed.length > 0 && slugifyAccountName(trimmed).length > 0;
}

export function buildCreateBrokerDepotPayload(
  selection: Extract<BrokerDepotTargetSelection, { mode: "create" }>,
): {
  name: string;
  accountType: "bank_portfolio";
  nativeCurrency: string;
  ownerLabel: string | null;
  institutionName: string | null;
  statementBook: false;
} {
  return {
    name: selection.name.trim(),
    accountType: "bank_portfolio",
    nativeCurrency: normalizeAccountNativeCurrency(
      "bank_portfolio",
      selection.nativeCurrency,
      DEFAULT_PORTFOLIO_BASE,
    ),
    ownerLabel: selection.ownerLabel.trim() || null,
    institutionName: selection.institutionName.trim() || null,
    statementBook: false,
  };
}
