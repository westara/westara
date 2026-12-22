/** Client-safe fetch helper for user instrument rows. */

import type { UserInstrumentRow } from "@/lib/captain/pricing/instrument-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export async function fetchUserInstrumentsClient(): Promise<
  UserInstrumentRow[]
> {
  const res = await fetch(withHouseholdPersonQuery("/api/instruments"), {
    cache: "no-store",
  });
  const data = (await res.json().catch(() => null)) as {
    instruments?: UserInstrumentRow[];
    error?: string;
  } | null;
  if (!res.ok || !data?.instruments) {
    throw new Error(data?.error ?? "Could not load instruments.");
  }
  return data.instruments;
}
