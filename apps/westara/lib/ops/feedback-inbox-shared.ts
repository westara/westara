import {
  FEEDBACK_SENTIMENTS,
  FEEDBACK_TOPIC_IDS,
  type FeedbackSentiment,
  type FeedbackTopicId,
} from "@/lib/captain/feedback/feedback-shared";
import {
  isOpsFeedbackReplyStatus,
  OPS_FEEDBACK_PLAN_FILTERS,
  type OpsFeedbackReplyStatus,
} from "@/lib/ops/feedback-reply-queue-shared";

export const OPS_FEEDBACK_NEGATIVE_SENTIMENTS = [
  "🙁",
  "😢",
] as const satisfies readonly FeedbackSentiment[];

/** Status keys must match `user_feedback.status` CHECK in `0058_user_feedback_ops_workflow.sql`. */
export const OPS_FEEDBACK_STATUSES = [
  "new",
  "triaged",
  "resolved",
  "wont_fix",
] as const;

export type OpsFeedbackStatus = (typeof OPS_FEEDBACK_STATUSES)[number];

export const OPS_FEEDBACK_PRIORITIES = ["high", "normal"] as const;

export type OpsFeedbackPriority = (typeof OPS_FEEDBACK_PRIORITIES)[number];

/** Visible subject prefix when the sender asked for a reply. */
export const FEEDBACK_PRIORITY_SUBJECT_PREFIX = "Priority · ";

export function opsFeedbackPriority(
  replyRequested: boolean | null | undefined,
): OpsFeedbackPriority {
  return replyRequested === true ? "high" : "normal";
}

/** Staff may write only when the captain asked for a reply. Null is not a yes. */
export function staffMayReplyToFeedback(
  replyRequested: boolean | null | undefined,
): boolean {
  return replyRequested === true;
}

/**
 * The only address staff may mail: the account email, and only after a request.
 * A missing or unusable address is not a different recipient.
 */
export function staffFeedbackReplyRecipient(input: {
  replyRequested: boolean | null | undefined;
  userEmail: string | null | undefined;
}): string | null {
  if (!staffMayReplyToFeedback(input.replyRequested)) return null;
  const email = input.userEmail?.trim() ?? "";
  if (!email.includes("@")) return null;
  return email;
}

export function feedbackPrioritySubject(
  base: string,
  replyRequested: boolean | null | undefined,
): string {
  if (replyRequested !== true) return base;
  if (base.startsWith(FEEDBACK_PRIORITY_SUBJECT_PREFIX)) return base;
  return `${FEEDBACK_PRIORITY_SUBJECT_PREFIX}${base}`;
}

export type OpsFeedbackListItem = {
  id: string;
  createdAt: string;
  topic: FeedbackTopicId;
  sentiment: FeedbackSentiment;
  status: OpsFeedbackStatus;
  bodyPreview: string;
  pageUrl: string | null;
  hasScreenshot: boolean;
  userId: string;
  userEmail: string | null;
  householdId: string | null;
  householdName: string | null;
  replyRequested: boolean;
  priority: OpsFeedbackPriority;
  planId: string | null;
  replyStatus: OpsFeedbackReplyStatus;
  answeredAt: string | null;
  answeredByUserId: string | null;
  deletionSoon: boolean;
};

export type OpsFeedbackDetail = OpsFeedbackListItem & {
  body: string;
  screenshotDataUrl: string | null;
  internalNote: string | null;
  resolvedAt: string | null;
  resolvedByUserId: string | null;
  resolvedByEmail: string | null;
  answeredByEmail: string | null;
};

export type OpsTenantFeedbackSnippet = {
  id: string;
  createdAt: string;
  topic: FeedbackTopicId;
  sentiment: FeedbackSentiment;
  status: OpsFeedbackStatus;
  bodyPreview: string;
  userEmail: string | null;
  replyRequested: boolean;
  priority: OpsFeedbackPriority;
};

export const OPS_FEEDBACK_STATUS_LABELS: Record<OpsFeedbackStatus, string> = {
  new: "New",
  triaged: "Triaged",
  resolved: "Resolved",
  wont_fix: "Won't fix",
};

/** Short ops hints — no trailing period. */
export const OPS_FEEDBACK_STATUS_HINTS: Record<OpsFeedbackStatus, string> = {
  new: "Not yet reviewed",
  triaged: "Looked at, still open",
  resolved: "Closed — done",
  wont_fix: "Closed — no change",
};

export const OPS_FEEDBACK_TOPIC_LABELS: Record<FeedbackTopicId, string> = {
  general: "General",
  bug: "Bug",
  feature: "Feature request",
  ux: "UX / usability",
  budget: "Budget & household",
  fleet: "Fleet & holdings",
  import: "Import & logbook",
  ai: "AI insights",
  other: "Other",
};

export function feedbackBodyPreview(body: string, max = 120): string {
  const trimmed = body.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max - 1)}…`;
}

/** SLA thresholds for ops feedback queue (hours / days). */
export const FEEDBACK_SLA_NEW_HOURS = 48;
export const FEEDBACK_SLA_OPEN_DAYS = 7;

export type OpsFeedbackSlaSummary = {
  /** Status = new and created older than 48h. */
  newOlderThan48h: number;
  /** Status new|triaged and created older than 7d. */
  openOlderThan7d: number;
  newCount: number;
  openCount: number;
};

export function emptyFeedbackSlaSummary(): OpsFeedbackSlaSummary {
  return {
    newOlderThan48h: 0,
    openOlderThan7d: 0,
    newCount: 0,
    openCount: 0,
  };
}

/** Age of a feedback row in hours (UTC). */
export function feedbackAgeHours(
  createdAtIso: string,
  now: Date = new Date(),
): number {
  const created = new Date(createdAtIso).getTime();
  if (Number.isNaN(created)) return 0;
  return Math.max(0, (now.getTime() - created) / 3_600_000);
}

/**
 * Pure SLA counters from list rows (client-side filter view).
 * Prefer server summary for global queue chips.
 */
export function computeFeedbackSlaFromItems(
  items: readonly { createdAt: string; status: OpsFeedbackStatus }[],
  now: Date = new Date(),
): OpsFeedbackSlaSummary {
  let newOlderThan48h = 0;
  let openOlderThan7d = 0;
  let newCount = 0;
  let openCount = 0;
  const openStatuses = new Set<OpsFeedbackStatus>(["new", "triaged"]);

  for (const item of items) {
    const hours = feedbackAgeHours(item.createdAt, now);
    if (item.status === "new") {
      newCount += 1;
      if (hours >= FEEDBACK_SLA_NEW_HOURS) newOlderThan48h += 1;
    }
    if (openStatuses.has(item.status)) {
      openCount += 1;
      if (hours >= FEEDBACK_SLA_OPEN_DAYS * 24) openOlderThan7d += 1;
    }
  }

  return { newOlderThan48h, openOlderThan7d, newCount, openCount };
}

/** Past the inbox SLA. Open over 7 days, or still new after 2 days. */
export function feedbackLateLabel(
  item: { createdAt: string; status: OpsFeedbackStatus },
  now: Date = new Date(),
): "Open more than 7 days" | "New more than 2 days" | null {
  const hours = feedbackAgeHours(item.createdAt, now);
  const open = item.status === "new" || item.status === "triaged";
  if (open && hours >= FEEDBACK_SLA_OPEN_DAYS * 24) {
    return "Open more than 7 days";
  }
  if (item.status === "new" && hours >= FEEDBACK_SLA_NEW_HOURS) {
    return "New more than 2 days";
  }
  return null;
}

export function isNegativeFeedbackSentiment(sentiment: string): boolean {
  return (OPS_FEEDBACK_NEGATIVE_SENTIMENTS as readonly string[]).includes(
    sentiment,
  );
}

export function opsFeedbackTopicOptions(): FeedbackTopicId[] {
  return [...FEEDBACK_TOPIC_IDS];
}

export function opsFeedbackSentimentOptions(): FeedbackSentiment[] {
  return [...FEEDBACK_SENTIMENTS];
}

export function opsFeedbackStatusOptions(): OpsFeedbackStatus[] {
  return [...OPS_FEEDBACK_STATUSES];
}

/** Inbox list filters — URL-synced on `/ops/feedback`. */
export type OpsFeedbackFilters = {
  q: string;
  /** Empty string = all statuses (default list view). */
  status: string;
  topic: string;
  sentiment: string;
  negativeOnly: boolean;
  hasScreenshot: boolean;
  from: string;
  to: string;
  /** "" | yes | no — "Ich möchte eine Antwort". */
  replyWish: "" | "yes" | "no";
  /** "" or a reply-queue status. */
  replyStatus: "" | OpsFeedbackReplyStatus;
  /** Household tariff id, or "" for all. */
  plan: string;
  /** Substring of the stored page path. */
  pagePath: string;
};

/** Default list view: all statuses. */
export const OPS_FEEDBACK_DEFAULT_FILTERS: OpsFeedbackFilters = {
  q: "",
  status: "",
  topic: "",
  sentiment: "",
  negativeOnly: false,
  hasScreenshot: false,
  from: "",
  to: "",
  replyWish: "",
  replyStatus: "",
  plan: "",
  pagePath: "",
};

/** @deprecated Same as default — kept for call-site clarity. */
export const OPS_FEEDBACK_ALL_STATUS_FILTERS: OpsFeedbackFilters = {
  ...OPS_FEEDBACK_DEFAULT_FILTERS,
};

const OPS_ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isOpsIsoDate(value: string): boolean {
  return OPS_ISO_DATE_RE.test(value);
}

function isOpsFeedbackStatus(value: string): value is OpsFeedbackStatus {
  return (OPS_FEEDBACK_STATUSES as readonly string[]).includes(value);
}

function isOpsFeedbackTopic(value: string): value is FeedbackTopicId {
  return (FEEDBACK_TOPIC_IDS as readonly string[]).includes(value);
}

function isOpsFeedbackSentiment(value: string): value is FeedbackSentiment {
  return (FEEDBACK_SENTIMENTS as readonly string[]).includes(value);
}

function isOpsFeedbackPlan(value: string): boolean {
  return (OPS_FEEDBACK_PLAN_FILTERS as readonly string[]).includes(value);
}

function isOpsFeedbackReplyWish(value: string): value is "yes" | "no" {
  return value === "yes" || value === "no";
}

/**
 * Parse inbox filters from the page URL.
 * - omitted `status` / `status=all` → all statuses (`""`, default)
 * - invalid enum / date params are dropped (avoid API 400 sticky errors)
 * - detail sheet id is ignored here (pass through separately)
 */
export function parseOpsFeedbackFiltersFromSearchParams(
  params: URLSearchParams | { get(name: string): string | null },
): OpsFeedbackFilters {
  const statusRaw = params.get("status");
  let status = OPS_FEEDBACK_DEFAULT_FILTERS.status;
  if (statusRaw === "all" || statusRaw === null || statusRaw === "") {
    status = "";
  } else if (isOpsFeedbackStatus(statusRaw)) {
    status = statusRaw;
  }

  return sanitizeOpsFeedbackFilters({
    q: params.get("q")?.trim() ?? "",
    status,
    topic: params.get("topic")?.trim() ?? "",
    sentiment: params.get("sentiment")?.trim() ?? "",
    negativeOnly:
      params.get("negativeOnly") === "1" ||
      params.get("negativeOnly") === "true",
    hasScreenshot:
      params.get("hasScreenshot") === "1" ||
      params.get("hasScreenshot") === "true",
    from: params.get("from")?.trim() ?? "",
    to: params.get("to")?.trim() ?? "",
    replyWish: (params.get("replyWish")?.trim() ??
      "") as OpsFeedbackFilters["replyWish"],
    replyStatus: (params.get("replyStatus")?.trim() ??
      "") as OpsFeedbackFilters["replyStatus"],
    plan: params.get("plan")?.trim() ?? "",
    pagePath: params.get("pagePath")?.trim() ?? "",
  });
}

/** Drop values that would 400 `opsFeedbackSearchSchema`. */
export function sanitizeOpsFeedbackFilters(
  filters: OpsFeedbackFilters,
): OpsFeedbackFilters {
  let status = filters.status;
  if (status !== "" && !isOpsFeedbackStatus(status)) {
    status = OPS_FEEDBACK_DEFAULT_FILTERS.status;
  }
  return {
    q: filters.q.trim().slice(0, 200),
    status,
    topic: isOpsFeedbackTopic(filters.topic) ? filters.topic : "",
    sentiment: isOpsFeedbackSentiment(filters.sentiment)
      ? filters.sentiment
      : "",
    negativeOnly: Boolean(filters.negativeOnly),
    hasScreenshot: Boolean(filters.hasScreenshot),
    from: isOpsIsoDate(filters.from.trim()) ? filters.from.trim() : "",
    to: isOpsIsoDate(filters.to.trim()) ? filters.to.trim() : "",
    replyWish: isOpsFeedbackReplyWish(filters.replyWish)
      ? filters.replyWish
      : "",
    replyStatus: isOpsFeedbackReplyStatus(filters.replyStatus)
      ? filters.replyStatus
      : "",
    plan: isOpsFeedbackPlan(filters.plan) ? filters.plan : "",
    pagePath: filters.pagePath.trim().slice(0, 200),
  };
}

/**
 * Serialize filters for the browser URL (omit defaults to keep links short).
 * Pass `id` to keep an open detail sheet deep-link.
 */
export function serializeOpsFeedbackFiltersToSearchParams(
  filters: OpsFeedbackFilters,
  options?: { id?: string | null },
): URLSearchParams {
  const safe = sanitizeOpsFeedbackFilters(filters);
  const params = new URLSearchParams();
  if (safe.q) params.set("q", safe.q);
  // Default is all (`""`) — omit from URL. Explicit filters set status=new|…
  if (safe.status) {
    params.set("status", safe.status);
  }
  if (safe.topic) params.set("topic", safe.topic);
  if (safe.sentiment) params.set("sentiment", safe.sentiment);
  if (safe.negativeOnly) params.set("negativeOnly", "1");
  if (safe.hasScreenshot) params.set("hasScreenshot", "1");
  if (safe.from) params.set("from", safe.from);
  if (safe.to) params.set("to", safe.to);
  if (safe.replyWish) params.set("replyWish", safe.replyWish);
  if (safe.replyStatus) params.set("replyStatus", safe.replyStatus);
  if (safe.plan) params.set("plan", safe.plan);
  if (safe.pagePath) params.set("pagePath", safe.pagePath);
  if (options?.id) params.set("id", options.id);
  return params;
}

export function buildOpsFeedbackListPath(
  filters: OpsFeedbackFilters,
  options?: { id?: string | null },
): string {
  const params = serializeOpsFeedbackFiltersToSearchParams(filters, options);
  const qs = params.toString();
  return qs ? `/ops/feedback?${qs}` : "/ops/feedback";
}

export function isTerminalFeedbackStatus(status: OpsFeedbackStatus): boolean {
  return status === "resolved" || status === "wont_fix";
}

export function resolveFeedbackResolvedFields(input: {
  nextStatus: OpsFeedbackStatus;
  actorUserId: string;
  now?: Date;
}): {
  resolvedAt: Date | null;
  resolvedBy: string | null;
} {
  if (isTerminalFeedbackStatus(input.nextStatus)) {
    return {
      resolvedAt: input.now ?? new Date(),
      resolvedBy: input.actorUserId,
    };
  }
  return { resolvedAt: null, resolvedBy: null };
}
