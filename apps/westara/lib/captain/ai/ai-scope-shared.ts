/** Client-safe Ask Westara scope — household ledger Me / person / All. */

import { captainLocaleForAi } from "@/lib/captain/ai/ai-response-locale-shared";
import {
  type HouseholdLedgerScopeSnapshot,
  type HouseholdPersonFilter,
  parseHouseholdPersonFilter,
  resolveLedgerFilterUserIds,
  resolveLedgerWriteUserId,
} from "@/lib/household/ledger-scope-shared";
import type { HouseholdRole } from "@/lib/household/roles-shared";
import type { CaptainLocale } from "@/lib/i18n/config";

export type AiScopeFilter = "me" | "person" | "all";

/** Captain app UI locale — passed through to Ask system prompts. */
export type AiScopeLocale = CaptainLocale;

export type AiScope = {
  actorUserId: string;
  /** Entitled household members (solo = `[actorUserId]`). */
  memberUserIds: string[];
  filter: AiScopeFilter;
  personUserId: string | null;
  isReadOnly: boolean;
  locale: AiScopeLocale;
  /** Resolved `user_id IN …` for reads. Empty = no leak. */
  filterUserIds: string[];
  /** Target `user_id` for new rows; null when the actor cannot write. */
  writeUserId: string | null;
  role: HouseholdRole;
};

export function normalizeAiScopeLocale(
  locale: string | null | undefined,
): AiScopeLocale {
  return captainLocaleForAi(locale);
}

/**
 * Ask/recap body `person` — omitted is Me (fail closed).
 * Money surfaces still treat a missing URL param as All.
 */
export function parseAiPersonParam(
  value: string | null | undefined,
): HouseholdPersonFilter {
  const raw = value?.trim() ?? "";
  if (!raw) return { kind: "me" };
  return parseHouseholdPersonFilter(raw);
}

export function householdPersonFilterFromAiScope(
  scope: Pick<AiScope, "filter" | "personUserId">,
): HouseholdPersonFilter {
  if (scope.filter === "person" && scope.personUserId) {
    return { kind: "person", userId: scope.personUserId };
  }
  if (scope.filter === "me") return { kind: "me" };
  return { kind: "all" };
}

export function aiScopeFromLedgerSnapshot(
  snapshot: Pick<
    HouseholdLedgerScopeSnapshot,
    | "actorUserId"
    | "memberUserIds"
    | "filter"
    | "filterUserIds"
    | "isReadOnly"
    | "writeUserId"
    | "role"
  >,
  locale?: string | null,
): AiScope {
  return {
    actorUserId: snapshot.actorUserId,
    memberUserIds: [...snapshot.memberUserIds],
    filter: snapshot.filter.kind,
    personUserId:
      snapshot.filter.kind === "person" ? snapshot.filter.userId : null,
    isReadOnly: snapshot.isReadOnly,
    locale: normalizeAiScopeLocale(locale),
    filterUserIds: [...snapshot.filterUserIds],
    writeUserId: snapshot.writeUserId,
    role: snapshot.role,
  };
}

/** Solo / test helper — actor books only. Prefer `householdAiScope` for Me/All. */
export function actorAiScope(
  actorUserId: string,
  locale: string | null | undefined = "en",
  options?: { isReadOnly?: boolean },
): AiScope {
  const isReadOnly = options?.isReadOnly === true;
  return householdAiScope({
    actorUserId,
    memberUserIds: [actorUserId],
    filter: { kind: "me" },
    role: isReadOnly ? "viewer" : "owner",
    locale,
  });
}

/** Build AiScope from the same membership + filter rules as money surfaces. */
export function householdAiScope(input: {
  actorUserId: string;
  memberUserIds: readonly string[];
  filter: HouseholdPersonFilter;
  role?: HouseholdRole;
  locale?: string | null;
}): AiScope {
  const actorUserId = input.actorUserId.trim();
  const role = input.role ?? "owner";
  const memberUserIds = uniqueUserIds(input.memberUserIds);
  const filterUserIds = resolveLedgerFilterUserIds({
    actorUserId,
    memberUserIds,
    filter: input.filter,
  });
  const writeUserId = resolveLedgerWriteUserId({
    actorUserId,
    actorRole: role,
    memberUserIds,
    filter: input.filter,
  });
  return aiScopeFromLedgerSnapshot(
    {
      actorUserId,
      memberUserIds,
      filter: input.filter,
      filterUserIds,
      isReadOnly: role === "viewer",
      writeUserId,
      role,
    },
    input.locale,
  );
}

/**
 * Ledger write proposals (recategorize, rules, transfer, envelope, attribution).
 * Me: actor rows. Person: that member's rows when the actor may write them
 * (own person chip, or admin/owner viewing that person).
 * All: never a write union — except a single-person book (solo / implicit All).
 */
export function canEmitAiWriteProposals(
  scope: Pick<
    AiScope,
    | "isReadOnly"
    | "filter"
    | "writeUserId"
    | "role"
    | "actorUserId"
    | "personUserId"
    | "filterUserIds"
  >,
): boolean {
  if (scope.isReadOnly || scope.writeUserId == null) return false;
  if (scope.filter === "all") {
    return isSinglePersonWritableBook(scope);
  }
  if (scope.filter === "me") return true;
  const personId = scope.personUserId;
  if (!personId) return false;
  if (personId === scope.actorUserId) return true;
  return scope.role === "owner" || scope.role === "admin";
}

/** All is a read union unless the entitled set is one writable person. */
function isSinglePersonWritableBook(
  scope: Pick<AiScope, "filterUserIds" | "writeUserId">,
): boolean {
  const ids = scope.filterUserIds.filter((id) => id.trim());
  return ids.length === 1 && scope.writeUserId === ids[0];
}

/** Run a ledger proposal builder only when {@link canEmitAiWriteProposals}. */
export function ledgerProposalIfAllowed<T>(
  scope: Parameters<typeof canEmitAiWriteProposals>[0],
  build: () => T | null,
): T | null {
  if (!canEmitAiWriteProposals(scope)) return null;
  return build();
}

/**
 * Confirm visibility from the current chip + role (no membership fetch).
 * Server Apply still checks real membership and row ownership.
 */
export function canConfirmAiProposalUnderFilter(input: {
  isReadOnly: boolean;
  actorRole: HouseholdRole;
  actorUserId: string;
  filter: HouseholdPersonFilter;
  /** Entitled members in the current filter (All union). */
  filterUserIds?: readonly string[];
  /** Fallback when the client only knows household size. */
  entitledMemberCount?: number;
}): boolean {
  if (input.isReadOnly || input.actorRole === "viewer") return false;
  const actorUserId = input.actorUserId.trim();
  if (input.filter.kind === "person") {
    if (!actorUserId) return false;
    if (input.filter.userId === actorUserId) return true;
    return input.actorRole === "owner" || input.actorRole === "admin";
  }
  if (input.filter.kind === "all") {
    const ids = (input.filterUserIds ?? [])
      .map((id) => id.trim())
      .filter(Boolean);
    if (ids.length > 0) {
      return ids.length === 1 && ids[0] === actorUserId;
    }
    const n = input.entitledMemberCount;
    if (typeof n === "number" && Number.isFinite(n)) {
      return n <= 1;
    }
    return false;
  }
  return true;
}

/** New Ask thread when filter or membership changes. */
export function aiAskConversationKey(input: {
  personParam: string;
  householdId: string | null;
  memberCount: number;
}): string {
  const person = input.personParam.trim() || "all";
  const household = input.householdId?.trim() || "solo";
  const members = Number.isFinite(input.memberCount)
    ? Math.max(0, Math.floor(input.memberCount))
    : 0;
  return `${person}:${household}:${members}`;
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
