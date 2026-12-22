import { OPS_STAFF_LOCALE } from "@/lib/ops/ops-time-shared";

/**
 * Staff customer timeline.
 *
 * One row per lifecycle step. Stripe and the app can both record the same
 * step; a later row of the same kind within a minute is dropped. Billing
 * kinds keep the earlier row, and Stripe sorts first when the times match.
 * Signup, first seen, and last seen stay even when billing is empty.
 * Labels are English, like the rest of Captain Ops. Times are Europe/Berlin.
 */

export const CUSTOMER_TIMELINE_KINDS = [
  "first_seen",
  "signup",
  "trial_start",
  "paid",
  "plan_change",
  "cancel",
  "expiry",
  "comeback",
  "last_seen",
] as const;

export type CustomerTimelineKind = (typeof CUSTOMER_TIMELINE_KINDS)[number];

export type CustomerTimelineSource = "stripe" | "app";

export const CUSTOMER_TIMELINE_LABELS: Record<CustomerTimelineKind, string> = {
  first_seen: "First seen",
  signup: "Signup",
  trial_start: "Trial start",
  paid: "Paid",
  plan_change: "Plan change",
  cancel: "Cancel",
  expiry: "Expiry",
  comeback: "Comeback",
  last_seen: "Last seen",
};

/** Same-kind rows from the other source inside this window are one step. */
export const CUSTOMER_TIMELINE_DEDUPE_MS = 60_000;

const BERLIN_TIME = new Intl.DateTimeFormat(OPS_STAFF_LOCALE, {
  timeZone: "Europe/Berlin",
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZoneName: "short",
});

const KIND_ORDER = new Map(
  CUSTOMER_TIMELINE_KINDS.map((kind, index) => [kind, index]),
);

export type CustomerTimelineStamp = {
  id: string;
  at: string;
};

export type CustomerTimelineStripeEvent = {
  id: string;
  type: string;
  at: string;
};

export type CustomerTimelineFacts = {
  signedUpAt: string | null;
  firstSeenAt: string | null;
  lastSeenAt: string | null;
  trialStartedAt: string | null;
  paidAt: string | null;
  planChanges: readonly CustomerTimelineStamp[];
  cancels: readonly CustomerTimelineStamp[];
  expiries: readonly CustomerTimelineStamp[];
  comebacks: readonly CustomerTimelineStamp[];
  stripeEvents: readonly CustomerTimelineStripeEvent[];
};

export type CustomerTimelineEvent = {
  id: string;
  kind: CustomerTimelineKind;
  label: string;
  source: CustomerTimelineSource;
  sourceLabel: "Stripe" | "App";
  at: string;
  atLabel: string;
};

export type CustomerTimelineSnapshot = {
  userId: string;
  householdId: string | null;
  events: CustomerTimelineEvent[];
};

type Draft = {
  id: string;
  kind: CustomerTimelineKind;
  source: CustomerTimelineSource;
  at: string;
};

export function formatCustomerTimelineWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return BERLIN_TIME.format(date);
}

function sourceRank(source: CustomerTimelineSource): number {
  return source === "stripe" ? 0 : 1;
}

function timeMs(iso: string): number | null {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

function appDraft(
  kind: CustomerTimelineKind,
  id: string,
  at: string | null,
): Draft | null {
  if (!at || timeMs(at) == null) return null;
  return { id, kind, source: "app", at };
}

/** Earliest paid invoice and the latest subscription deletion. */
export function stripeEventsToDrafts(
  events: readonly CustomerTimelineStripeEvent[],
): Draft[] {
  const paid = events
    .filter(
      (event) => event.type === "invoice.paid" && timeMs(event.at) != null,
    )
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const deleted = events
    .filter(
      (event) =>
        event.type === "customer.subscription.deleted" &&
        timeMs(event.at) != null,
    )
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const drafts: Draft[] = [];
  const firstPaid = paid[0];
  if (firstPaid) {
    drafts.push({
      id: firstPaid.id,
      kind: "paid",
      source: "stripe",
      at: firstPaid.at,
    });
  }
  const lastDeleted = deleted.at(-1);
  if (lastDeleted) {
    drafts.push({
      id: lastDeleted.id,
      kind: "expiry",
      source: "stripe",
      at: lastDeleted.at,
    });
  }
  return drafts;
}

function draftsFromFacts(facts: CustomerTimelineFacts, nowMs: number): Draft[] {
  const drafts: Draft[] = [];
  const signup = appDraft("signup", "app:signup", facts.signedUpAt);
  const firstSeenAt = facts.firstSeenAt ?? facts.signedUpAt;
  const firstSeen = appDraft("first_seen", "app:first_seen", firstSeenAt);
  if (firstSeen) drafts.push(firstSeen);
  if (signup) drafts.push(signup);
  const lastSeen = appDraft("last_seen", "app:last_seen", facts.lastSeenAt);
  if (lastSeen) drafts.push(lastSeen);
  const trial = appDraft(
    "trial_start",
    "app:trial_start",
    facts.trialStartedAt,
  );
  if (trial) drafts.push(trial);
  const paid = appDraft("paid", "app:paid", facts.paidAt);
  if (paid) drafts.push(paid);
  for (const row of facts.planChanges) {
    const draft = appDraft("plan_change", `app:plan_change:${row.id}`, row.at);
    if (draft) drafts.push(draft);
  }
  for (const row of facts.cancels) {
    const draft = appDraft("cancel", `app:cancel:${row.id}`, row.at);
    if (draft) drafts.push(draft);
  }
  for (const row of facts.expiries) {
    const at = timeMs(row.at);
    if (at == null || at > nowMs) continue;
    drafts.push({
      id: `app:expiry:${row.id}`,
      kind: "expiry",
      source: "app",
      at: row.at,
    });
  }
  for (const row of facts.comebacks) {
    const draft = appDraft("comeback", `app:comeback:${row.id}`, row.at);
    if (draft) drafts.push(draft);
  }
  drafts.push(...stripeEventsToDrafts(facts.stripeEvents));
  return drafts;
}

function dedupeDrafts(drafts: readonly Draft[]): Draft[] {
  const sorted = [...drafts].sort((a, b) => {
    const byTime = Date.parse(a.at) - Date.parse(b.at);
    if (byTime !== 0) return byTime;
    const bySource = sourceRank(a.source) - sourceRank(b.source);
    if (bySource !== 0) return bySource;
    const byKind =
      (KIND_ORDER.get(a.kind) ?? 0) - (KIND_ORDER.get(b.kind) ?? 0);
    if (byKind !== 0) return byKind;
    return a.id.localeCompare(b.id);
  });
  const kept: Draft[] = [];
  for (const draft of sorted) {
    const at = timeMs(draft.at);
    if (at == null) continue;
    const clash = kept.some((prev) => {
      if (prev.kind !== draft.kind) return false;
      const delta = Math.abs(Date.parse(prev.at) - at);
      if (prev.source !== draft.source) {
        return delta <= CUSTOMER_TIMELINE_DEDUPE_MS;
      }
      return delta === 0;
    });
    if (clash) continue;
    kept.push(draft);
  }
  return kept;
}

function toEvent(draft: Draft): CustomerTimelineEvent {
  return {
    id: draft.id,
    kind: draft.kind,
    label: CUSTOMER_TIMELINE_LABELS[draft.kind],
    source: draft.source,
    sourceLabel: draft.source === "stripe" ? "Stripe" : "App",
    at: draft.at,
    atLabel: formatCustomerTimelineWhen(draft.at),
  };
}

export function customerTimelineFromFacts(
  facts: CustomerTimelineFacts,
  now: Date = new Date(),
): CustomerTimelineEvent[] {
  return dedupeDrafts(draftsFromFacts(facts, now.getTime())).map(toEvent);
}

export const EMPTY_CUSTOMER_TIMELINE_FACTS: CustomerTimelineFacts = {
  signedUpAt: null,
  firstSeenAt: null,
  lastSeenAt: null,
  trialStartedAt: null,
  paidAt: null,
  planChanges: [],
  cancels: [],
  expiries: [],
  comebacks: [],
  stripeEvents: [],
};
