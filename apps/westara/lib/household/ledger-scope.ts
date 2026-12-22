import "server-only";

import { eq, inArray, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { cache } from "react";

import { withServiceDb, withServiceDbTransaction, withUserDb } from "@/lib/db";
import type { CaptainDb } from "@/lib/db/with-user";
import {
  getHouseholdForDataScope,
  type PrimaryHousehold,
} from "@/lib/entitlements/household";
import {
  type HouseholdLedgerScopeSnapshot,
  type HouseholdPersonFilter,
  resolveLedgerFilterUserIds,
  resolveLedgerWriteUserId,
} from "@/lib/household/ledger-scope-shared";
import { listHouseholdMemberUserIds } from "@/lib/household/members";
import { HouseholdWriteAccessError } from "@/lib/household/write-access";

export type HouseholdLedgerScope = HouseholdLedgerScopeSnapshot;

/** Who the actor's ledger spans: their data-scope household and its members. */
type HouseholdLedgerMembership = {
  household: PrimaryHousehold | null;
  /** `[actor]` without a household; the owner is always included. */
  memberUserIds: readonly string[];
};

/** The two membership reads behind every scope. Always fresh. */
async function loadHouseholdLedgerMembership(
  actorUserId: string,
): Promise<HouseholdLedgerMembership> {
  const household = await getHouseholdForDataScope(actorUserId);
  if (!household) return { household: null, memberUserIds: [actorUserId] };
  const listed = await listHouseholdMemberUserIds(household.id);
  return {
    household,
    memberUserIds: listed.includes(household.ownerId)
      ? listed
      : [household.ownerId, ...listed],
  };
}

type HouseholdLedgerMembershipSlot = {
  read: Promise<HouseholdLedgerMembership> | null;
};

/**
 * One slot per RSC render and actor. React `cache` keys it on the id string
 * and keeps it for that one request: never across requests or users. Outside
 * a render (route handlers, server actions, cron, MCP) React has no request,
 * so each call gets a new empty slot and reads fresh: a membership write there
 * (invite accept, leave, remove, transfer, end sharing) is never followed by
 * a cached read.
 */
const householdLedgerMembershipSlot = cache(
  (_actorUserId: string): HouseholdLedgerMembershipSlot => ({ read: null }),
);

/**
 * Membership for one actor, read once per render (Übersicht ran ~20 scope
 * resolutions per load). Only a found household is shared. A "no household"
 * answer may predate the day-0 bootstrap the captain layout runs while the
 * page renders in parallel, and a failed read must not stick for the whole
 * render: both make the next caller read fresh, as before.
 */
async function readHouseholdLedgerMembership(
  actorUserId: string,
): Promise<HouseholdLedgerMembership> {
  const slot = householdLedgerMembershipSlot(actorUserId);
  if (slot.read) {
    const shared = await slot.read.catch(() => null);
    if (shared?.household) return shared;
  }
  const read = loadHouseholdLedgerMembership(actorUserId);
  slot.read = read;
  return read;
}

export async function resolveHouseholdLedgerScope(
  actorUserId: string,
  filter: HouseholdPersonFilter = { kind: "all" },
): Promise<HouseholdLedgerScope> {
  const membership = await readHouseholdLedgerMembership(actorUserId);
  const household = membership.household;
  if (!household) {
    const memberUserIds = [actorUserId];
    return {
      actorUserId,
      householdId: null,
      role: "owner",
      isReadOnly: false,
      isInvitedMember: false,
      memberUserIds,
      filter,
      filterUserIds: resolveLedgerFilterUserIds({
        actorUserId,
        memberUserIds,
        filter,
      }),
      writeUserId: resolveLedgerWriteUserId({
        actorUserId,
        actorRole: "owner",
        memberUserIds,
        filter,
      }),
    };
  }

  // Own copy per scope: the render's membership is shared between callers.
  const memberUserIds = [...membership.memberUserIds];
  const isInvitedMember = household.role !== "owner";
  const isReadOnly = household.role === "viewer";

  return {
    actorUserId,
    householdId: household.id,
    role: household.role,
    isReadOnly,
    isInvitedMember,
    memberUserIds,
    filter,
    filterUserIds: resolveLedgerFilterUserIds({
      actorUserId,
      memberUserIds,
      filter,
    }),
    writeUserId: resolveLedgerWriteUserId({
      actorUserId,
      actorRole: household.role,
      memberUserIds,
      filter,
    }),
  };
}

/** Predicate for `user_id IN filterUserIds`. Empty ids match nothing (no `IN ()`). */
export function ledgerUserIdPredicate(
  column: PgColumn,
  userIds: readonly string[],
): SQL {
  if (userIds.length === 0) return sql`false`;
  const only = userIds[0];
  if (userIds.length === 1 && only) return eq(column, only);
  return inArray(column, [...userIds]);
}

/**
 * Own-book Me (RLS session). False for All / another person — those use the
 * service pool. Never treat another member as `withUserDb(otherMember)`.
 */
export function isOwnOnlyHouseholdLedgerScope(
  scope: HouseholdLedgerScope,
): boolean {
  const only = scope.filterUserIds[0];
  return (
    scope.filterUserIds.length === 1 &&
    only === scope.actorUserId &&
    (scope.writeUserId == null || scope.writeUserId === scope.actorUserId)
  );
}

/**
 * Membership is already verified on `scope`. Never session-as-owner (Phase 1b).
 * Own-only Me uses tenant RLS; All / another person uses a service **read**
 * (no wrapping transaction — keep vendor I/O and `revalidateTag` outside).
 */
export async function withHouseholdLedgerDb<T>(
  scope: HouseholdLedgerScope,
  fn: (db: CaptainDb) => Promise<T>,
): Promise<T> {
  const only = scope.filterUserIds[0];
  if (isOwnOnlyHouseholdLedgerScope(scope) && only) {
    return withUserDb(only, fn);
  }
  return withServiceDb(fn);
}

/**
 * Persist + derive on the household ledger. Own Me → `withUserDb` (already a
 * TX). All / another person → owner-pool **transaction** without setting
 * `app.current_user_id` to the other member.
 */
export async function withHouseholdLedgerWrite<T>(
  scope: HouseholdLedgerScope,
  fn: (db: CaptainDb) => Promise<T>,
): Promise<T> {
  const only = scope.filterUserIds[0];
  if (isOwnOnlyHouseholdLedgerScope(scope) && only) {
    return withUserDb(only, fn);
  }
  return withServiceDbTransaction(fn);
}

/**
 * Per-person FIFO / replay against one member. Never `withUserDb(otherMember)`.
 */
export async function withHouseholdMemberDb<T>(
  scope: HouseholdLedgerScope,
  memberUserId: string,
  fn: (db: CaptainDb) => Promise<T>,
): Promise<T> {
  if (!scope.filterUserIds.includes(memberUserId)) {
    throw new Error("HOUSEHOLD_MEMBER_NOT_IN_FILTER");
  }
  const personScope: HouseholdLedgerScope = {
    ...scope,
    filter: { kind: "person", userId: memberUserId },
    filterUserIds: [memberUserId],
    writeUserId: scope.writeUserId === memberUserId ? scope.writeUserId : null,
  };
  return withHouseholdLedgerDb(personScope, fn);
}

export function assertLedgerWriteUserId(scope: HouseholdLedgerScope): string {
  if (!scope.writeUserId) {
    throw new HouseholdWriteAccessError();
  }
  return scope.writeUserId;
}
