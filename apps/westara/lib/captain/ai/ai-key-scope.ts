import "server-only";

import { and, eq, inArray } from "drizzle-orm";

import {
  SHARED_ACCOUNT_ATTRIBUTIONS,
  scopeIncludesOtherMembers,
} from "@/lib/captain/ai/ai-key-scope-shared";
import { withUserDb } from "@/lib/db";
import { accounts } from "@/lib/db/domain-schema";
import { resolveHouseholdLedgerScope } from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

/**
 * Lookup failures are logged without the error object: driver errors carry
 * the query and its params (account and user ids). Only the error class and
 * a short SQLSTATE-style code are kept.
 */
export function keyScopeLookupErrorTag(err: unknown): {
  name: string;
  code?: string;
} {
  const name = err instanceof Error ? err.name : typeof err;
  const pick = (v: unknown): string | undefined =>
    typeof v === "string" && /^[0-9A-Z_]{1,16}$/.test(v) ? v : undefined;
  const direct = (err as { code?: unknown } | null)?.code;
  const cause = (err as { cause?: { code?: unknown } } | null)?.cause?.code;
  const code = pick(direct) ?? pick(cause);
  return code ? { name, code } : { name };
}

function logKeyScopeLookupFailure(lookup: string, err: unknown): void {
  console.error("[ai/key-scope] lookup failed (fail closed)", {
    lookup,
    ...keyScopeLookupErrorTag(err),
  });
}

/** Account labels that count as the owner's own data. */
const OWN_ACCOUNT_ATTRIBUTIONS: ReadonlySet<string> = new Set([
  "mine",
  "unassigned",
]);

/**
 * True when a prompt built from this scope can carry anyone else's data:
 * another member's rows, or the actor's own joint/partner-labelled accounts.
 * Fail-closed: any lookup error counts as "includes others".
 */
export async function aiScopeIncludesOtherPeople(input: {
  actorUserId: string;
  filterUserIds: readonly string[];
}): Promise<boolean> {
  if (scopeIncludesOtherMembers(input)) return true;
  const ownIds = input.filterUserIds.filter((id) => id === input.actorUserId);
  if (ownIds.length === 0) return false;
  try {
    const rows = await withUserDb(input.actorUserId, (db) =>
      db
        .select({ id: accounts.id })
        .from(accounts)
        .where(
          and(
            eq(accounts.userId, input.actorUserId),
            inArray(accounts.attribution, [...SHARED_ACCOUNT_ATTRIBUTIONS]),
          ),
        )
        .limit(1),
    );
    return rows.length > 0;
  } catch (err) {
    logKeyScopeLookupFailure("shared_account", err);
    return true;
  }
}

/**
 * Bank bookings of one account (AIS sync auto-categorize, CSV upload): own
 * data only when the actor owns the data and the account is the actor's own,
 * labelled mine or unassigned. Without a host account (AIS only; CSV callers
 * treat a missing account as others), any joint/partner account of the actor
 * counts. Unknown account or lookup error → others (fail closed).
 */
export async function aiBankAccountIncludesOtherPeople(input: {
  actorUserId: string;
  dataUserId: string;
  hostAccountId?: string | null;
}): Promise<boolean> {
  if (input.dataUserId !== input.actorUserId) return true;
  if (!input.hostAccountId) {
    return aiScopeIncludesOtherPeople({
      actorUserId: input.actorUserId,
      filterUserIds: [input.actorUserId],
    });
  }
  const hostAccountId = input.hostAccountId;
  try {
    const rows = await withUserDb(input.actorUserId, (db) =>
      db
        .select({ attribution: accounts.attribution })
        .from(accounts)
        .where(
          and(
            eq(accounts.id, hostAccountId),
            eq(accounts.userId, input.actorUserId),
          ),
        )
        .limit(1),
    );
    const row = rows[0];
    if (!row) return true;
    return !OWN_ACCOUNT_ATTRIBUTIONS.has(String(row.attribution ?? ""));
  } catch (err) {
    logKeyScopeLookupFailure("host_account", err);
    return true;
  }
}

/** Same check for a household person chip (Me / person / All). */
export async function aiPersonFilterIncludesOtherPeople(
  actorUserId: string,
  filter: HouseholdPersonFilter,
): Promise<boolean> {
  try {
    const scope = await resolveHouseholdLedgerScope(actorUserId, filter);
    return aiScopeIncludesOtherPeople({
      actorUserId,
      filterUserIds: scope.filterUserIds,
    });
  } catch (err) {
    logKeyScopeLookupFailure("ledger_scope", err);
    return true;
  }
}
