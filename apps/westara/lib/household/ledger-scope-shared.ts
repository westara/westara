/** Client-safe household ledger filter + write rules (person-owned union). */

import type { HouseholdRole } from "@/lib/household/roles-shared";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** URL query for Me / person / All (`?person=me|all|<uuid>`). */
export const HOUSEHOLD_PERSON_QUERY = "person";

export type HouseholdPersonFilter =
  | { kind: "me" }
  | { kind: "all" }
  | { kind: "person"; userId: string };

export type HouseholdLedgerScopeSnapshot = {
  actorUserId: string;
  householdId: string | null;
  role: HouseholdRole;
  isReadOnly: boolean;
  isInvitedMember: boolean;
  memberUserIds: string[];
  filter: HouseholdPersonFilter;
  filterUserIds: string[];
  /** Target `user_id` for new rows; null when the actor cannot write. */
  writeUserId: string | null;
};

export function parseHouseholdPersonFilter(
  value: string | null | undefined,
): HouseholdPersonFilter {
  const raw = value?.trim().toLowerCase() ?? "";
  if (!raw || raw === "all") return { kind: "all" };
  if (raw === "me") return { kind: "me" };
  if (UUID_RE.test(raw)) return { kind: "person", userId: raw };
  return { kind: "all" };
}

export function serializeHouseholdPersonFilter(
  filter: HouseholdPersonFilter,
): string {
  if (filter.kind === "person") return filter.userId;
  return filter.kind;
}

/** Mutation chip for a row owner — All is never a write target. */
export function householdPersonWriteFilter(
  userId: string,
): Extract<HouseholdPersonFilter, { kind: "person" }> {
  return { kind: "person", userId };
}

export function personFilterFromRequestUrl(url: string): HouseholdPersonFilter {
  return parseHouseholdPersonFilter(
    new URL(url).searchParams.get(HOUSEHOLD_PERSON_QUERY),
  );
}

/**
 * One `?person=` from page search params. A repeated key arrives as an
 * array; the first one wins, as on Finanzwerte (2026-12-22: `?person=me&
 * person=me` crashed both Übersicht dashboards).
 */
export function firstPersonSearchParam(
  value: string | string[] | undefined,
): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Attach the viewing `?person=` to an API path. `undefined` reads the page URL. */
export function withHouseholdPersonQuery(
  pathAndSearch: string,
  person?: string | null,
): string {
  const raw =
    person !== undefined
      ? person
      : typeof window === "undefined"
        ? null
        : new URLSearchParams(window.location.search).get(
            HOUSEHOLD_PERSON_QUERY,
          );
  const url = new URL(pathAndSearch, "https://westara.invalid");
  const filter = parseHouseholdPersonFilter(raw);
  if (filter.kind === "all") {
    url.searchParams.delete(HOUSEHOLD_PERSON_QUERY);
  } else {
    url.searchParams.set(
      HOUSEHOLD_PERSON_QUERY,
      serializeHouseholdPersonFilter(filter),
    );
  }
  return `${url.pathname}${url.search}`;
}

/**
 * Me / person / All chip. Drops `accountId` so a host from the previous
 * person (or junk) cannot ride along on the next scope.
 */
export function applyHouseholdPersonSearchParams(
  currentSearch: string,
  nextPerson: string,
): string {
  const params = new URLSearchParams(currentSearch);
  if (nextPerson === "all") {
    params.delete(HOUSEHOLD_PERSON_QUERY);
  } else {
    params.set(HOUSEHOLD_PERSON_QUERY, nextPerson);
  }
  params.delete("accountId");
  return params.toString();
}

/**
 * Read union: `user_id IN filterUserIds` after membership is verified.
 * Unknown person or actor not in the household → empty (no leak).
 */
export function resolveLedgerFilterUserIds(input: {
  actorUserId: string;
  memberUserIds: readonly string[];
  filter: HouseholdPersonFilter;
}): string[] {
  const members = uniqueUserIds(input.memberUserIds);
  if (members.length === 0) {
    return input.filter.kind === "person" &&
      input.filter.userId !== input.actorUserId
      ? []
      : [input.actorUserId];
  }
  if (!members.includes(input.actorUserId)) return [];

  if (input.filter.kind === "me") return [input.actorUserId];
  if (input.filter.kind === "all") return members;
  return members.includes(input.filter.userId) ? [input.filter.userId] : [];
}

/**
 * New-row owner. Members always write as themselves. Admin/owner may write as
 * another member only when the filter is explicitly that person.
 */
export function resolveLedgerWriteUserId(input: {
  actorUserId: string;
  actorRole: HouseholdRole;
  memberUserIds: readonly string[];
  filter: HouseholdPersonFilter;
}): string | null {
  if (input.actorRole === "viewer") return null;
  const members = uniqueUserIds(input.memberUserIds);
  if (members.length === 0) {
    if (
      input.filter.kind === "person" &&
      input.filter.userId !== input.actorUserId
    ) {
      return null;
    }
    return input.actorUserId;
  }
  if (!members.includes(input.actorUserId)) return null;

  if (input.filter.kind === "person") {
    if (!members.includes(input.filter.userId)) return null;
    if (input.filter.userId === input.actorUserId) return input.actorUserId;
    if (input.actorRole === "owner" || input.actorRole === "admin") {
      return input.filter.userId;
    }
    return null;
  }

  return input.actorUserId;
}

/** Existing-row mutation. All is not a license to edit someone else's books. */
export function canWriteHouseholdLedgerRow(input: {
  actorUserId: string;
  actorRole: HouseholdRole;
  rowUserId: string;
  filter: HouseholdPersonFilter;
}): boolean {
  if (input.actorRole === "viewer") return false;
  if (input.rowUserId === input.actorUserId) {
    if (input.filter.kind === "person") {
      return input.filter.userId === input.actorUserId;
    }
    return true;
  }
  if (input.actorRole !== "owner" && input.actorRole !== "admin") return false;
  return (
    input.filter.kind === "person" && input.filter.userId === input.rowUserId
  );
}

function uniqueUserIds(ids: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    const trimmed = id.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}
