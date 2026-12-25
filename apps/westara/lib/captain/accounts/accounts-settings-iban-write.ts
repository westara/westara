import "server-only";

import { DomainError } from "@/lib/api/domain-error-shared";
import {
  isValidIbanFormat,
  parseIbanForStorage,
  parseManualIbanInput,
} from "@/lib/captain/accounts/account-iban-shared";
import { loadAccountLinkExtras } from "@/lib/captain/accounts/account-link-extras";
import { fullIbanRemovalPatch } from "@/lib/captain/accounts/accounts-settings-shared";
import { encryptHouseholdBookField } from "@/lib/captain/crypto/household-envelope";
import type { CaptainDb } from "@/lib/db/with-user";

/**
 * Account form input may be last-4 only; provider/connector callers (AIS,
 * eToro, WealthAPI, IBKR, restore) keep the strict full-IBAN rule so their
 * INVALID_IBAN catch-and-retry behaviour is unchanged.
 */
export function parseAccountIbanInput(
  raw: string | null | undefined,
  entry: "manual" | undefined,
): { iban: string | null; ibanLast4: string | null } {
  return entry === "manual"
    ? parseManualIbanInput(raw)
    : parseIbanForStorage(raw);
}

/**
 * `iban` / `ibanLast4` column updates for an account PATCH. The full IBAN is
 * sealed when the household book envelope is configured; otherwise (no
 * household, or no key outside production SaaS) it is stored as is.
 * Never logs or returns the IBAN to a caller other than the row update.
 */
export async function accountIbanUpdates(
  db: CaptainDb,
  input: {
    userId: string;
    accountId: string;
    target: {
      connectionStatus: string | null;
      householdId: string | null;
      iban: string | null;
    };
    patch: {
      iban?: string | null;
      ibanLast4?: string | null;
      ibanEntry?: "manual";
      removeFullIban?: true;
    };
  },
): Promise<{ iban?: string | null; ibanLast4?: string | null }> {
  const { target, patch } = input;
  const updates: { iban?: string | null; ibanLast4?: string | null } = {};
  if (patch.removeFullIban === true) {
    // Opt-out: drop the stored full IBAN, keep the last4 display label.
    const extras = await loadAccountLinkExtras(
      db,
      [input.userId],
      [input.accountId],
    );
    const extra = extras.get(input.accountId);
    const removal = fullIbanRemovalPatch({
      connectionStatus: target.connectionStatus,
      liveBookSources: extra?.liveBookSources,
      hasWatchOnly: extra?.hasWatchOnly,
    });
    if (!removal.ok) {
      throw new DomainError("IBAN_REMOVE_NOT_MANUAL", { httpStatus: 409 });
    }
    return removal.updates;
  }
  if (patch.iban !== undefined) {
    const ibanFields = parseAccountIbanInput(patch.iban, patch.ibanEntry);
    updates.iban = target.householdId
      ? await encryptHouseholdBookField(target.householdId, ibanFields.iban)
      : ibanFields.iban;
    updates.ibanLast4 = ibanFields.ibanLast4;
    return updates;
  }
  if (patch.ibanLast4 !== undefined) {
    const last4 = patch.ibanLast4?.trim().toUpperCase() || null;
    if (last4 && (last4.length > 4 || !/^[A-Z0-9]{1,4}$/.test(last4))) {
      throw new Error("INVALID_IBAN");
    }
    updates.ibanLast4 = last4;
  }
  // Re-seal a legacy plaintext IBAN on any edit that leaves `iban` alone.
  if (target.iban && target.householdId && isValidIbanFormat(target.iban)) {
    const sealed = await encryptHouseholdBookField(
      target.householdId,
      target.iban,
    );
    if (sealed && sealed !== target.iban) updates.iban = sealed;
  }
  return updates;
}
