/**
 * Page notices (Kante). Pure selection and hide windows.
 * One action banner, actions before hints, 24h snooze, 14 day dismiss.
 */

export const NOTICE_ACTION_SNOOZE_MS = 24 * 60 * 60 * 1000;
export const NOTICE_HINT_DISMISS_MS = 14 * 24 * 60 * 60 * 1000;
/** Visual only. The × on a toast still writes the 14 day dismiss. */
export const NOTICE_TOAST_VISIBLE_MS = 6_000;

export const NOTICE_PRIORITY = {
  payment: 400,
  reauth: 300,
  sync: 200,
  importReview: 100,
  btc: 40,
  etoro: 30,
  family: 20,
  companionBudgetPace: 18,
  companionUncategorized: 17,
  companionStale: 16,
  companionNewRecurring: 15,
  fileRead: 10,
} as const;

export type NoticeKind = "action" | "hint";
export type NoticePlacement = "banner" | "inline" | "slot" | "toast";

export type NoticeIcon =
  | "refresh"
  | "alert"
  | "rows"
  | "card"
  | "info"
  | "key"
  | "people"
  | "file";

export type NoticeCopyKey =
  | "sync"
  | "reauth"
  | "importReview"
  | "payment"
  | "btc"
  | "etoro"
  | "family"
  | "file"
  | "budgetPace"
  | "uncategorizedBacklog"
  | "staleBookings"
  | "newRecurring";

export type NoticeCandidate = {
  id: string;
  kind: NoticeKind;
  /** Higher wins the single banner. Hints never outrank an action. */
  priority: number;
  placement: NoticePlacement;
  /** Older wins a priority tie. */
  raisedAt: number;
};

export type NoticeReauthPhase = "soon" | "ended";
export type NoticeSyncCause = "failed" | "empty";

export type NoticeDraft = NoticeCandidate & {
  /** role=alert only while urgent and not yet seen this visit. */
  urgent: boolean;
  icon: NoticeIcon;
  copyKey: NoticeCopyKey;
  /** Institution label. Omitted when the sentence must stay generic. */
  name?: string;
  connectionId?: string;
  /** Live product rows of one login. Sync retries these. Reauth stays on connectionId. */
  connectionIds?: string[];
  accountId?: string;
  /** Expired consent uses "has ended". The 14-day window stays "ends soon". */
  reauthPhase?: NoticeReauthPhase;
  /** "empty" only when the stored error is a no-data fetch. */
  syncCause?: NoticeSyncCause;
  /** finAPI GmbH, BANKSapi, or GoCardless. Absent stays provider-neutral. */
  providerLabel?: string;
  /** No login to refetch. The button opens the account. */
  opensAccount?: boolean;
  /** Companion nudge deep-link (inline hint). */
  href?: string;
  nudgeCount?: number;
  nudgeDays?: number;
  nudgeSpentPct?: number;
  nudgeElapsedPct?: number;
  nudgePayee?: string;
};

export type NoticeHideEntry = {
  kind: NoticeKind;
  hiddenUntil: number | null;
  seenAt: number | null;
};

export type NoticeHideMap = Record<string, NoticeHideEntry>;

export const EMPTY_NOTICE_HIDE_MAP: NoticeHideMap = {};

export function noticeHideUntil(kind: NoticeKind, nowMs: number): number {
  return (
    nowMs +
    (kind === "action" ? NOTICE_ACTION_SNOOZE_MS : NOTICE_HINT_DISMISS_MS)
  );
}

/** Hidden while now is strictly before hiddenUntil. Equal means visible again. */
export function isNoticeHidden(
  entry: Pick<NoticeHideEntry, "hiddenUntil"> | undefined,
  nowMs: number,
): boolean {
  if (!entry || entry.hiddenUntil == null) return false;
  return Number.isFinite(entry.hiddenUntil) && nowMs < entry.hiddenUntil;
}

export function noticeIsAlert(input: {
  urgent: boolean;
  seenAt: number | null | undefined;
}): boolean {
  return input.urgent && input.seenAt == null;
}

/**
 * Keep role=alert for the rest of this visit after seenAt is written.
 * The next visit reads seenAt and stays quiet.
 */
export function noticeStaysAlert(input: {
  urgent: boolean;
  seenAt: number | null | undefined;
  announcedThisVisit: boolean;
}): boolean {
  return (
    input.announcedThisVisit ||
    noticeIsAlert({ urgent: input.urgent, seenAt: input.seenAt })
  );
}

/** Next hide expiry after now. Null when nothing is still snoozed. */
export function nextNoticeWakeMs(
  hides: Readonly<
    Record<string, Pick<NoticeHideEntry, "hiddenUntil"> | undefined>
  >,
  nowMs: number,
): number | null {
  let next: number | null = null;
  for (const entry of Object.values(hides)) {
    const until = entry?.hiddenUntil;
    if (until == null || !Number.isFinite(until) || until <= nowMs) continue;
    if (next == null || until < next) next = until;
  }
  return next;
}

export function noticeHideMapForUser(
  store: Readonly<Record<string, NoticeHideMap>>,
  userId: string,
): NoticeHideMap {
  if (!userId) return EMPTY_NOTICE_HIDE_MAP;
  return store[userId] ?? EMPTY_NOTICE_HIDE_MAP;
}

export function applyNoticeHide(
  map: NoticeHideMap,
  id: string,
  kind: NoticeKind,
  nowMs: number,
): NoticeHideMap {
  const current = map[id];
  return {
    ...map,
    [id]: {
      kind,
      hiddenUntil: noticeHideUntil(kind, nowMs),
      seenAt: current?.seenAt ?? null,
    },
  };
}

/** Same map reference when every id is already seen. */
export function markNoticesSeen(
  map: NoticeHideMap,
  notices: readonly { id: string; kind: NoticeKind }[],
  nowMs: number,
): NoticeHideMap {
  let next: NoticeHideMap | null = null;
  for (const notice of notices) {
    const current = (next ?? map)[notice.id];
    if (current?.seenAt != null) continue;
    if (!next) next = { ...map };
    next[notice.id] = {
      kind: current?.kind ?? notice.kind,
      hiddenUntil: current?.hiddenUntil ?? null,
      seenAt: nowMs,
    };
  }
  return next ?? map;
}

function finiteOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Per-user map. Unknown shapes are dropped. */
export function parseNoticeHideStore(
  raw: string | null,
): Record<string, NoticeHideMap> | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    return null;
  const store: Record<string, NoticeHideMap> = {};
  for (const [userId, value] of Object.entries(parsed)) {
    if (
      !userId ||
      !value ||
      typeof value !== "object" ||
      Array.isArray(value)
    ) {
      continue;
    }
    const map: NoticeHideMap = {};
    for (const [id, entry] of Object.entries(value)) {
      if (!id || !entry || typeof entry !== "object" || Array.isArray(entry)) {
        continue;
      }
      const record = entry as Record<string, unknown>;
      const kind =
        record.kind === "action" || record.kind === "hint" ? record.kind : null;
      if (!kind) continue;
      map[id] = {
        kind,
        hiddenUntil: finiteOrNull(record.hiddenUntil),
        seenAt: finiteOrNull(record.seenAt),
      };
    }
    if (Object.keys(map).length > 0) store[userId] = map;
  }
  return Object.keys(store).length > 0 ? store : null;
}

function compareNotices(a: NoticeCandidate, b: NoticeCandidate): number {
  if (a.priority !== b.priority) return b.priority - a.priority;
  if (a.raisedAt !== b.raisedAt) return a.raisedAt - b.raisedAt;
  if (a.id < b.id) return -1;
  if (a.id > b.id) return 1;
  return 0;
}

/**
 * One banner. The next banner-action becomes an inline tile.
 * Further banner-actions wait until a higher one is snoozed.
 * Authored inline and slot actions stay. Action toasts are dropped.
 * Hint banners wait until no action banner is open. One slot, one hint toast.
 */
export function selectPageNotices<T extends NoticeCandidate>(
  candidates: readonly T[],
  hides: Readonly<
    Record<string, Pick<NoticeHideEntry, "hiddenUntil"> | undefined>
  >,
  nowMs: number,
): T[] {
  const seen = new Set<string>();
  const unique: T[] = [];
  for (const candidate of candidates) {
    if (candidate.kind === "action" && candidate.placement === "toast")
      continue;
    if (isNoticeHidden(hides[candidate.id], nowMs)) continue;
    if (seen.has(candidate.id)) continue;
    seen.add(candidate.id);
    unique.push(candidate);
  }

  const actions = unique.filter((candidate) => candidate.kind === "action");
  const hints = unique.filter((candidate) => candidate.kind === "hint");
  const bannerActions = actions
    .filter((candidate) => candidate.placement === "banner")
    .sort(compareNotices);
  const authored = actions
    .filter(
      (candidate) =>
        candidate.placement === "inline" || candidate.placement === "slot",
    )
    .sort(compareNotices);
  const lead = bannerActions[0] ? [bannerActions[0]] : [];
  const demoted = bannerActions[1]
    ? [{ ...bannerActions[1], placement: "inline" as const }]
    : [];
  const actionOut = [
    ...lead,
    ...[...demoted, ...authored].sort(compareNotices),
  ];

  const hintBanners = hints
    .filter((candidate) => candidate.placement === "banner")
    .sort(compareNotices);
  const slots = hints
    .filter((candidate) => candidate.placement === "slot")
    .sort(compareNotices);
  const inlines = hints
    .filter((candidate) => candidate.placement === "inline")
    .sort(compareNotices);
  const toasts = hints
    .filter((candidate) => candidate.placement === "toast")
    .sort(compareNotices);

  const hintOut: T[] = [];
  if (!bannerActions[0] && hintBanners[0]) hintOut.push(hintBanners[0]);
  if (slots[0]) hintOut.push(slots[0]);
  hintOut.push(...inlines);
  if (toasts[0]) hintOut.push(toasts[0]);

  return [...actionOut, ...hintOut];
}
