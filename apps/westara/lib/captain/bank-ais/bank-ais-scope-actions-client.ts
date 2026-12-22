import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import type { BankAisConnectScope } from "@/lib/captain/bank-ais/bank-ais-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export type BankAisAddScopesResponse = {
  link?: string | null;
  completed?: boolean;
  unavailable?: boolean;
  needsSignIn?: boolean;
  stillImporting?: boolean;
  consentCannotAdd?: boolean;
  pendingRemove?: boolean;
  vendorUnavailable?: boolean;
  absentScopes?: BankAisConnectScope[];
};

export type BankAisRemoveScopesResponse = {
  removed?: string[];
  failed?: string[];
  refused?: "busy" | "last_type" | "last_account" | "unsupported" | null;
};

export function bankAisScopeTitles(
  scopes: readonly BankAisConnectScope[],
  title: (scope: BankAisConnectScope) => string,
): string {
  return scopes.map((scope) => title(scope)).join(", ");
}

export async function postBankAisAddScopes(input: {
  connectionId: string;
  scopes: readonly BankAisConnectScope[];
  returnTo: string;
  consentRefresh?: boolean;
}): Promise<BankAisAddScopesResponse> {
  return captainFetchJson<BankAisAddScopesResponse>(
    withHouseholdPersonQuery(
      `/api/bank-ais/connections/${input.connectionId}/reauth`,
    ),
    {
      method: "POST",
      body: JSON.stringify({
        returnTo: input.returnTo,
        scopes: input.scopes,
        scope: input.scopes[0],
        ...(input.consentRefresh ? { consentRefresh: true } : {}),
      }),
    },
  );
}

export async function postBankAisRemoveScopes(input: {
  connectionId: string;
  scopes: readonly BankAisConnectScope[];
}): Promise<BankAisRemoveScopesResponse> {
  return captainFetchJson<BankAisRemoveScopesResponse>(
    withHouseholdPersonQuery(
      `/api/bank-ais/connections/${input.connectionId}/remove-scopes`,
    ),
    {
      method: "POST",
      body: JSON.stringify({ scopes: input.scopes }),
    },
  );
}
