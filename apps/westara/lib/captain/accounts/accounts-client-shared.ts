/** Client-safe fetch helpers for account settings rows. */

import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import type { AccountAttribution } from "@/lib/household/attribution-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

const ATTRIBUTION_LABELS = ["mine", "joint", "partner"] as const;

export async function patchAccountAttributionClient(
  id: string,
  attribution: Exclude<AccountAttribution, "unassigned">,
  person?: string | null,
): Promise<AccountSettingsRow> {
  if (
    !(ATTRIBUTION_LABELS as readonly string[]).includes(attribution) ||
    !id.trim()
  ) {
    throw new Error("Could not update account attribution");
  }
  const data = await captainFetchJson<{ account?: AccountSettingsRow }>(
    withHouseholdPersonQuery(`/api/settings/accounts/${id}`, person),
    { method: "PATCH", body: JSON.stringify({ attribution }) },
  );
  if (!data?.account) {
    throw new Error("Could not update account attribution");
  }
  return data.account;
}

export function warnAccountsRefreshFailure(error: unknown): void {
  if (process.env.NODE_ENV === "production") return;
  console.warn("[accounts-refresh]", { error });
}

export async function fetchAccountsSettingsClient(): Promise<
  AccountSettingsRow[]
> {
  const res = await fetch(withHouseholdPersonQuery("/api/settings/accounts"), {
    cache: "no-store",
  });
  const data = (await res.json().catch(() => null)) as {
    accounts?: AccountSettingsRow[];
    error?: string;
  } | null;
  if (!res.ok || !data?.accounts) {
    throw new Error(data?.error ?? "Could not load accounts.");
  }
  return data.accounts;
}

/**
 * The account as the server sees it now: what is on it, or that nobody knows.
 * Best effort: null when it cannot be read.
 */
export async function readAccountSettingsRow(
  accountId: string | null,
): Promise<AccountSettingsRow | null> {
  if (!accountId) return null;
  try {
    const rows = await fetchAccountsSettingsClient();
    return rows.find((row) => row.id === accountId) ?? null;
  } catch {
    return null;
  }
}
