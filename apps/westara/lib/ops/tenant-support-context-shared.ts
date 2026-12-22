/** Client-safe tenant support context — no financial fields. */

import type { AiUsageTask } from "@/lib/captain/ai/ai-usage-shared";
import type {
  GrokAccessPath,
  GrokPathKind,
  GrokWhoPays,
} from "@/lib/captain/integrations/grok-connection-path-shared";
import type { OpsTenantFeedbackSnippet } from "@/lib/ops/feedback-inbox-shared";
import {
  formatOpsConnectKindsLine,
  formatOpsTenantConnectLoginLine,
  type OpsConnectKindCount,
  type OpsTenantConnectLogin,
} from "@/lib/ops/ops-connect-activation-shared";
import {
  buildOpsOpenBankingCaptainPlaybook,
  labelOpsOpenBankingAttentionReason,
  labelOpsOpenBankingErrorBucket,
  type OpsOpenBankingAttentionReason,
  type OpsOpenBankingErrorBucket,
  type OpsOpenBankingPlaybook,
  pickOpsOpenBankingAttentionReason,
} from "@/lib/ops/ops-open-banking-attention-shared";

/** Owner's effective Grok path for support — no secrets. */
export type OpsTenantGrokPathSummary = {
  kind: GrokPathKind;
  path: GrokAccessPath;
  whoPays: GrokWhoPays;
  live: boolean;
  planIncludesGrok: boolean;
  platformGrokEnabled: boolean;
  hasUserApiKey: boolean;
};

export type OpsSupportSignal = {
  kind: "activity" | "onboarding" | "billing" | "error_hint";
  message: string;
  at: string | null;
};

export function estimateOnboardingStep(input: {
  completed: boolean;
  displayName: string;
  captainFocus: string;
  onboardingIntent: string | null;
}): string | null {
  if (input.completed) return "complete";
  if (!input.displayName.trim()) return "profile";
  if (input.captainFocus === "unified" && !input.onboardingIntent) {
    return "focus";
  }
  if (input.onboardingIntent) {
    return "portfolio";
  }
  return "household";
}

export function resolveOwnerLastActive(input: {
  explicitLastSeenAt: string | null;
  auditLogLastSeenAt: string | null;
}): {
  at: string | null;
  source: "explicit" | "audit_log" | null;
} {
  if (input.explicitLastSeenAt) {
    return { at: input.explicitLastSeenAt, source: "explicit" };
  }
  if (input.auditLogLastSeenAt) {
    return { at: input.auditLogLastSeenAt, source: "audit_log" };
  }
  return { at: null, source: null };
}

export function resolveOnboardingStepDisplay(input: {
  persistedStep: string | null;
  estimatedStep: string | null;
  completed: boolean;
}): {
  step: string | null;
  source: "persisted" | "estimated" | null;
} {
  if (input.completed) {
    return { step: "complete", source: "persisted" };
  }
  if (input.persistedStep) {
    return { step: input.persistedStep, source: "persisted" };
  }
  if (input.estimatedStep) {
    return { step: input.estimatedStep, source: "estimated" };
  }
  return { step: null, source: null };
}

/**
 * Metadata-only Open Banking AIS snapshot.
 * No IBANs, holders, amounts, or legal-entity strings.
 * Short catalog brand is allowed on the tenant sheet only.
 */
export type OpsTenantOpenBankingSummary = {
  connectionCount: number;
  linkedCount: number;
  expiredCount: number;
  errorCount: number;
  pendingCount: number;
  revokedCount: number;
  reauthSoonCount: number;
  lastSyncedAt: string | null;
  /** Incomplete first-form leftovers (not a live Holen failure). */
  incompleteCount: number;
  addScopeMissCount: number;
  staleBookingCount: number;
  /** Distinct bank logins (vendor groups), excluding revoked. */
  loginCount: number;
  kindCounts: OpsConnectKindCount[];
  /** Short brand + kinds + status per login — tenant Support only. */
  logins: OpsTenantConnectLogin[];
  primaryReason: OpsOpenBankingAttentionReason | null;
  errorBucket: OpsOpenBankingErrorBucket | null;
  playbook: OpsOpenBankingPlaybook | null;
};

export function emptyOpsTenantOpenBankingSummary(): OpsTenantOpenBankingSummary {
  return {
    connectionCount: 0,
    linkedCount: 0,
    expiredCount: 0,
    errorCount: 0,
    pendingCount: 0,
    revokedCount: 0,
    reauthSoonCount: 0,
    lastSyncedAt: null,
    incompleteCount: 0,
    addScopeMissCount: 0,
    staleBookingCount: 0,
    loginCount: 0,
    kindCounts: [],
    logins: [],
    primaryReason: null,
    errorBucket: null,
    playbook: null,
  };
}

export function opsTenantOpenBankingNeedsAttention(
  summary: OpsTenantOpenBankingSummary,
): boolean {
  return (
    summary.expiredCount > 0 ||
    summary.errorCount > 0 ||
    (summary.incompleteCount ?? 0) > 0 ||
    (summary.addScopeMissCount ?? 0) > 0 ||
    summary.reauthSoonCount > 0 ||
    (summary.staleBookingCount ?? 0) > 0
  );
}

export function labelOpsTenantOpenBankingStatus(
  summary: OpsTenantOpenBankingSummary,
): { status: "ok" | "warn"; label: string } {
  const reason =
    pickOpsOpenBankingAttentionReason({
      errorCount: summary.errorCount,
      expiredCount: summary.expiredCount,
      incompleteCount: summary.incompleteCount ?? 0,
      reauthSoonCount: summary.reauthSoonCount,
      staleBookingCount: summary.staleBookingCount ?? 0,
      addScopeMissCount: summary.addScopeMissCount ?? 0,
    }) ?? summary.primaryReason;
  if (!reason) {
    return {
      status: "ok",
      label: summary.connectionCount > 0 ? "Linked" : "Not connected",
    };
  }
  return {
    status: "warn",
    label: labelOpsOpenBankingAttentionReason(reason),
  };
}

/** Operator-facing counts line — no IBANs, holders, or amounts. */
export function formatOpsTenantOpenBankingDetail(
  summary: OpsTenantOpenBankingSummary,
): string {
  if (summary.connectionCount <= 0) {
    return "No connections · file import available";
  }
  const loginCount = summary.loginCount ?? 0;
  const kindsLine = formatOpsConnectKindsLine(summary.kindCounts ?? []);
  const parts = [
    loginCount > 0 ? `${loginCount} login${loginCount === 1 ? "" : "s"}` : null,
    kindsLine,
    `${summary.linkedCount} linked`,
    `${summary.expiredCount} expired`,
    `${summary.errorCount} error`,
    `${summary.pendingCount} pending`,
  ].filter((part): part is string => Boolean(part));
  if ((summary.incompleteCount ?? 0) > 0) {
    parts.push(`${summary.incompleteCount} incomplete form`);
  }
  if ((summary.addScopeMissCount ?? 0) > 0) {
    parts.push(`${summary.addScopeMissCount} extra type form`);
  }
  if (summary.reauthSoonCount > 0) {
    parts.push(`${summary.reauthSoonCount} reauth soon`);
  }
  if ((summary.staleBookingCount ?? 0) > 0) {
    parts.push(`${summary.staleBookingCount} stale bookings`);
  }
  const bucket = labelOpsOpenBankingErrorBucket(summary.errorBucket);
  if (bucket) parts.push(bucket);
  return parts.join(" · ");
}

export function formatOpsTenantConnectLoginsBlock(
  summary: Pick<OpsTenantOpenBankingSummary, "logins">,
): string[] {
  return (summary.logins ?? []).map(formatOpsTenantConnectLoginLine);
}

export function resolveOpsTenantOpenBankingPlaybook(
  summary: OpsTenantOpenBankingSummary,
): OpsOpenBankingPlaybook | null {
  const reason =
    pickOpsOpenBankingAttentionReason({
      errorCount: summary.errorCount,
      expiredCount: summary.expiredCount,
      incompleteCount: summary.incompleteCount ?? 0,
      reauthSoonCount: summary.reauthSoonCount,
      staleBookingCount: summary.staleBookingCount ?? 0,
      addScopeMissCount: summary.addScopeMissCount ?? 0,
    }) ?? summary.primaryReason;
  if (summary.playbook && summary.primaryReason === reason) {
    return summary.playbook;
  }
  return buildOpsOpenBankingCaptainPlaybook({
    primaryReason: reason,
    errorCount: summary.errorCount,
    expiredCount: summary.expiredCount,
    incompleteCount: summary.incompleteCount ?? 0,
    reauthSoonCount: summary.reauthSoonCount,
    staleBookingCount: summary.staleBookingCount ?? 0,
    addScopeMissCount: summary.addScopeMissCount ?? 0,
    linkedCount: summary.linkedCount,
    errorBucket: summary.errorBucket,
  });
}

export function buildOpenBankingSupportSignal(
  summary: OpsTenantOpenBankingSummary,
): OpsSupportSignal | null {
  if (summary.connectionCount <= 0) return null;
  const playbook = resolveOpsTenantOpenBankingPlaybook(summary);
  if (playbook && opsTenantOpenBankingNeedsAttention(summary)) {
    return {
      kind: "error_hint",
      message: `Open Banking: ${playbook.headline}`,
      at: summary.lastSyncedAt,
    };
  }
  const parts = [
    `${summary.connectionCount} AIS connection${summary.connectionCount === 1 ? "" : "s"}`,
  ];
  if (summary.linkedCount > 0) parts.push(`${summary.linkedCount} linked`);
  if (summary.expiredCount > 0) parts.push(`${summary.expiredCount} expired`);
  if (summary.errorCount > 0) parts.push(`${summary.errorCount} error`);
  if (summary.pendingCount > 0) parts.push(`${summary.pendingCount} pending`);
  if ((summary.incompleteCount ?? 0) > 0) {
    parts.push(`${summary.incompleteCount} incomplete form`);
  }
  if ((summary.addScopeMissCount ?? 0) > 0) {
    parts.push(`${summary.addScopeMissCount} extra type form`);
  }
  if (summary.reauthSoonCount > 0) {
    parts.push(`${summary.reauthSoonCount} reauth soon`);
  }
  if ((summary.staleBookingCount ?? 0) > 0) {
    parts.push(`${summary.staleBookingCount} stale bookings`);
  }
  return {
    kind: opsTenantOpenBankingNeedsAttention(summary)
      ? "error_hint"
      : "activity",
    message: `Open Banking: ${parts.join(" · ")}`,
    at: summary.lastSyncedAt,
  };
}

export type OpsSupportChecklistStatus = "ok" | "warn" | "pending" | "na";

export type OpsSupportChecklistItem = {
  id: string;
  label: string;
  status: OpsSupportChecklistStatus;
  detail: string;
};

export type OpsTenantSupportContext = {
  ownerLastSeenAt: string | null;
  ownerLastActiveSource: "explicit" | "audit_log" | null;
  /** Owner email verified (SaaS). */
  emailVerified: boolean;
  onboardingStatus: "complete" | "in_progress";
  onboardingCompletedAt: string | null;
  onboardingStep: string | null;
  onboardingStepSource: "persisted" | "estimated" | null;
  /** @deprecated Prefer `onboardingStep` — kept for API compatibility. */
  estimatedOnboardingStep: string | null;
  captainFocus: string | null;
  onboardingIntent: string | null;
  planId: string | null;
  billingMode: string | null;
  recentActivity: {
    windowDays: number;
    logbookEvents: number;
    aiChatEvents: number;
    aiEstimatedCredits: number;
    aiByTask: Record<AiUsageTask, number>;
    aiFailures: number;
    totalEvents: number;
  };
  /** AIS connection status counts (owner-scoped under FORCE RLS). */
  openBanking: OpsTenantOpenBankingSummary | null;
  /** Owner Grok path (platform vs BYOK vs none). */
  grokPath: OpsTenantGrokPathSummary | null;
  signals: OpsSupportSignal[];
  recentFeedback: OpsTenantFeedbackSnippet[];
  lastCompedGrantAt: string | null;
  /** Operator checklist (metadata only). */
  checklist: OpsSupportChecklistItem[];
};

/**
 * Fixed operator checklist for the tenant Support tab — metadata only.
 */
export function buildOpsSupportChecklist(input: {
  emailVerified: boolean;
  onboardingComplete: boolean;
  onboardingStep: string | null;
  planId: string | null;
  billingMode: string | null;
  grokPath: OpsTenantGrokPathSummary | null;
  openBanking: OpsTenantOpenBankingSummary | null;
  openFeedbackCount: number;
  lastSeenAt: string | null;
}): OpsSupportChecklistItem[] {
  const items: OpsSupportChecklistItem[] = [];

  items.push({
    id: "email",
    label: "Email verified",
    status: input.emailVerified ? "ok" : "warn",
    detail: input.emailVerified
      ? "Owner email is verified"
      : "Owner has not verified email yet",
  });

  items.push({
    id: "onboarding",
    label: "Onboarding",
    status: input.onboardingComplete ? "ok" : "pending",
    detail: input.onboardingComplete
      ? "Complete"
      : input.onboardingStep
        ? `In progress · step ${input.onboardingStep}`
        : "In progress",
  });

  const plan = input.planId ?? "saas_free";
  const mode = input.billingMode ?? "none";
  items.push({
    id: "plan",
    label: "Plan & billing mode",
    status: "ok",
    detail: `${plan} · ${mode}`,
  });

  if (input.grokPath) {
    const live = input.grokPath.live;
    items.push({
      id: "grok",
      label: "Grok path",
      status: live
        ? "ok"
        : input.grokPath.kind === "included_setup"
          ? "warn"
          : "pending",
      detail: formatGrokPathSupportMessage(input.grokPath),
    });
  } else {
    items.push({
      id: "grok",
      label: "Grok path",
      status: "na",
      detail: "Not loaded",
    });
  }

  if (input.openBanking && input.openBanking.connectionCount > 0) {
    const playbook = resolveOpsTenantOpenBankingPlaybook(input.openBanking);
    items.push({
      id: "ais",
      label: "Open Banking",
      status: opsTenantOpenBankingNeedsAttention(input.openBanking)
        ? "warn"
        : "ok",
      detail: playbook
        ? `${playbook.headline} · ${formatOpsTenantOpenBankingDetail(input.openBanking)}`
        : formatOpsTenantOpenBankingDetail(input.openBanking),
    });
  } else {
    items.push({
      id: "ais",
      label: "Open Banking",
      status: "na",
      detail: formatOpsTenantOpenBankingDetail(
        input.openBanking ?? emptyOpsTenantOpenBankingSummary(),
      ),
    });
  }

  items.push({
    id: "feedback",
    label: "Open feedback",
    status: input.openFeedbackCount > 0 ? "pending" : "ok",
    detail:
      input.openFeedbackCount > 0
        ? `${input.openFeedbackCount} open item${input.openFeedbackCount === 1 ? "" : "s"}`
        : "None open",
  });

  items.push({
    id: "activity",
    label: "Last active",
    status: input.lastSeenAt ? "ok" : "pending",
    detail: input.lastSeenAt ? "Activity recorded" : "No activity yet",
  });

  return items;
}

export function formatGrokPathSupportMessage(
  grok: OpsTenantGrokPathSummary,
): string {
  const kindLabel =
    grok.kind === "live_byok"
      ? "Live · BYOK"
      : grok.kind === "live_platform"
        ? "Live · platform"
        : grok.kind === "included_setup"
          ? "Setup needed (plan includes)"
          : grok.kind === "plan_required"
            ? "Plan required"
            : "Not connected";
  const pays =
    grok.whoPays === "customer"
      ? "customer pays"
      : grok.whoPays === "platform"
        ? "platform pays"
        : "no live path";
  const byok = grok.hasUserApiKey ? " · personal key saved" : "";
  return `Grok: ${kindLabel} · ${pays}${byok}`;
}
