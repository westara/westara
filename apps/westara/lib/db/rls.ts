import { sql } from "drizzle-orm";
import { crudPolicy } from "drizzle-orm/neon";
import type { AnyPgColumn, PgPolicy } from "drizzle-orm/pg-core";

/**
 * Maps to `captain.uid()` — reads `app.current_user_id` set in withUserDb.
 * Neon provides its own `auth.uid()` (JWT); do not use it for tenant RLS.
 */
export const authUid = () => sql`(select captain.uid())`;

function asPolicies(policies: ReturnType<typeof crudPolicy>): PgPolicy[] {
  return policies.filter((p): p is PgPolicy => p != null);
}

/** Owner-only CRUD — `column = auth.uid()` */
export function userOwnedPolicies(userIdColumn: AnyPgColumn): PgPolicy[] {
  const clause = sql`${userIdColumn} = ${authUid()}`;
  return asPolicies(
    crudPolicy({
      role: "public",
      read: clause,
      modify: clause,
    }),
  );
}

/** Global reference / market data — read-only for app connections */
export function publicReadPolicies(): PgPolicy[] {
  return asPolicies(
    crudPolicy({
      role: "public",
      read: true,
      modify: false,
    }),
  );
}

function householdOwnerClause(householdIdColumn: AnyPgColumn) {
  return sql`${householdIdColumn} IN (SELECT id FROM households WHERE owner_id = ${authUid()})`;
}

/** Household-scoped rows — owner of the household may read and modify. */
export function householdOwnerPolicies(
  householdIdColumn: AnyPgColumn,
): PgPolicy[] {
  const clause = householdOwnerClause(householdIdColumn);
  return asPolicies(
    crudPolicy({
      role: "public",
      read: clause,
      modify: clause,
    }),
  );
}

/**
 * Household goals. Members can read a household row.
 * Only the creator can write it, and only inside a household they may write
 * (or a solo row with no household). Viewers cannot write.
 */
export function householdGoalPolicies(
  userIdColumn: AnyPgColumn,
  householdIdColumn: AnyPgColumn,
): PgPolicy[] {
  const read = sql`(
    ${userIdColumn} = ${authUid()}
    OR ${householdIdColumn} IN (
      SELECT id FROM households WHERE owner_id = ${authUid()}
      UNION
      SELECT household_id FROM household_members WHERE user_id = ${authUid()}
    )
  )`;
  const modify = sql`(
    ${userIdColumn} = ${authUid()}
    AND (
      ${householdIdColumn} IS NULL
      OR ${householdIdColumn} IN (
        SELECT id FROM households WHERE owner_id = ${authUid()}
        UNION
        SELECT household_id FROM household_members
        WHERE user_id = ${authUid()} AND role <> 'viewer'
      )
    )
  )`;
  return asPolicies(
    crudPolicy({
      role: "public",
      read,
      modify,
    }),
  );
}

/** Household-scoped rows the owner may read. Service connection writes them. */
export function householdOwnerReadPolicies(
  householdIdColumn: AnyPgColumn,
): PgPolicy[] {
  return asPolicies(
    crudPolicy({
      role: "public",
      read: householdOwnerClause(householdIdColumn),
      modify: false,
    }),
  );
}

/** Households the current user owns or belongs to. */
export function householdAccessibleClause(householdIdColumn: AnyPgColumn) {
  return sql`${householdIdColumn} IN (
    SELECT id FROM households WHERE owner_id = ${authUid()}
    UNION
    SELECT household_id FROM household_members WHERE user_id = ${authUid()}
  )`;
}

/** Households where the current user is owner or admin. */
export function householdAdminClause(householdIdColumn: AnyPgColumn) {
  return sql`${householdIdColumn} IN (
    SELECT id FROM households WHERE owner_id = ${authUid()}
    UNION
    SELECT household_id FROM household_members
    WHERE user_id = ${authUid()} AND role IN ('owner', 'admin')
  )`;
}

/** Members can read a household; only the owner may modify household rows. */
export function householdMembershipPolicies(
  householdIdColumn: AnyPgColumn,
  ownerIdColumn: AnyPgColumn,
): PgPolicy[] {
  const readClause = sql`${householdIdColumn} IN (
    SELECT household_id FROM household_members WHERE user_id = ${authUid()}
  ) OR ${ownerIdColumn} = ${authUid()}`;
  const modifyClause = sql`${ownerIdColumn} = ${authUid()}`;
  return asPolicies(
    crudPolicy({
      role: "public",
      read: readClause,
      modify: modifyClause,
    }),
  );
}

/** Audit rows owned by user; null user_id rows are service-only (auth throttle). */
export function auditLogPolicies(userIdColumn: AnyPgColumn): PgPolicy[] {
  const readClause = sql`${userIdColumn} = ${authUid()}`;
  const modifyClause = sql`(${userIdColumn} is null) or (${userIdColumn} = ${authUid()})`;
  return asPolicies(
    crudPolicy({
      role: "public",
      read: readClause,
      modify: modifyClause,
    }),
  );
}
