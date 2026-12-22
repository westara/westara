/**
 * Client-safe Sentry Ops posture + deep-link builders.
 * No secrets; DSN values never leave the server report as full strings.
 */

import type { OpsHealthStatus } from "@/lib/ops/platform-health-shared";

export type OpsSentryIssueSummary = {
  id: string;
  shortId: string;
  title: string;
  culprit: string | null;
  count: string;
  userCount: number;
  lastSeen: string;
  level: string | null;
  /** External Sentry UI URL for this issue. */
  permalink: string | null;
};

export type OpsSentryPostureReport = {
  generatedAt: string;
  status: OpsHealthStatus;
  detail: string;
  /** At least one of SENTRY_DSN / NEXT_PUBLIC_SENTRY_DSN is set. */
  dsnConfigured: boolean;
  publicDsnConfigured: boolean;
  serverDsnConfigured: boolean;
  /** SENTRY_AUTH_TOKEN present (Issues API). */
  authTokenConfigured: boolean;
  orgConfigured: boolean;
  projectConfigured: boolean;
  orgSlug: string | null;
  projectSlug: string | null;
  environment: string | null;
  /** Host for UI + API (default sentry.io). */
  regionHost: string;
  deepLinks: {
    issuesUnresolved: string | null;
    issuesAll: string | null;
    project: string | null;
  };
  /** Null when token/org/project missing or fetch failed. */
  recentIssues: OpsSentryIssueSummary[] | null;
  issuesFetchError: string | null;
  /** Operator guidance — no secrets. */
  notes: string[];
};

export function resolveSentryRegionHost(
  raw: string | null | undefined,
): string {
  const host = raw
    ?.trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/$/, "");
  if (!host) return "sentry.io";
  return host;
}

export function buildSentryOrgBaseUrl(
  regionHost: string,
  orgSlug: string,
): string {
  const host = resolveSentryRegionHost(regionHost);
  const org = orgSlug.trim();
  return `https://${host}/organizations/${encodeURIComponent(org)}`;
}

/** Open Sentry Issues with an arbitrary query (e.g. requestId:abc or is:unresolved). */
export function buildSentryIssuesSearchUrl(input: {
  regionHost?: string | null;
  orgSlug: string | null | undefined;
  projectSlug?: string | null;
  query?: string | null;
}): string | null {
  const org = input.orgSlug?.trim();
  if (!org) return null;
  const base = buildSentryOrgBaseUrl(input.regionHost ?? "sentry.io", org);
  const params = new URLSearchParams();
  if (input.query?.trim()) params.set("query", input.query.trim());
  if (input.projectSlug?.trim()) {
    // Project slug filter in issues UI (when known)
    params.set("project", input.projectSlug.trim());
  }
  const q = params.toString();
  return q ? `${base}/issues/?${q}` : `${base}/issues/`;
}

export function buildSentryRequestIdSearchUrl(input: {
  regionHost?: string | null;
  orgSlug: string | null | undefined;
  requestId: string;
  projectSlug?: string | null;
}): string | null {
  const id = input.requestId.trim();
  if (!id) return null;
  return buildSentryIssuesSearchUrl({
    regionHost: input.regionHost,
    orgSlug: input.orgSlug,
    projectSlug: input.projectSlug,
    query: `requestId:${id}`,
  });
}

export function buildSentryProjectUrl(input: {
  regionHost?: string | null;
  orgSlug: string | null | undefined;
  projectSlug: string | null | undefined;
}): string | null {
  const org = input.orgSlug?.trim();
  const project = input.projectSlug?.trim();
  if (!org || !project) return null;
  const base = buildSentryOrgBaseUrl(input.regionHost ?? "sentry.io", org);
  return `${base}/projects/${encodeURIComponent(project)}/`;
}

export function buildSentryIssuePermalink(input: {
  regionHost?: string | null;
  orgSlug: string | null | undefined;
  issueId: string;
}): string | null {
  const org = input.orgSlug?.trim();
  const id = input.issueId.trim();
  if (!org || !id) return null;
  const base = buildSentryOrgBaseUrl(input.regionHost ?? "sentry.io", org);
  return `${base}/issues/${encodeURIComponent(id)}/`;
}

export function deriveSentryOpsStatus(input: {
  dsnConfigured: boolean;
  orgConfigured: boolean;
  authTokenConfigured: boolean;
  issuesFetchError: string | null;
}): { status: OpsHealthStatus; detail: string } {
  if (!input.dsnConfigured) {
    return {
      status: "warn",
      detail: "DSN unset — errors only in Vercel logs",
    };
  }
  if (input.issuesFetchError) {
    return {
      status: "warn",
      detail: `DSN set · Issues API: ${input.issuesFetchError}`,
    };
  }
  if (!input.orgConfigured) {
    return {
      status: "ok",
      detail: "DSN set · add SENTRY_ORG for deep links",
    };
  }
  if (!input.authTokenConfigured) {
    return {
      status: "ok",
      detail: "DSN + org · token optional for live Issues list",
    };
  }
  return {
    status: "ok",
    detail: "DSN + deep links + Issues API ready",
  };
}

export type OpsSentryTip = {
  id: string;
  severity: "info" | "warn" | "action";
  title: string;
  detail: string;
  href?: string;
  cta?: string;
};

export function pickSentryNextAction(
  tips: readonly OpsSentryTip[],
): OpsSentryTip | null {
  return (
    tips.find((t) => t.severity === "action") ??
    tips.find((t) => t.severity === "warn") ??
    null
  );
}

export function buildSentryOpsTips(
  report: Pick<
    OpsSentryPostureReport,
    | "dsnConfigured"
    | "orgConfigured"
    | "authTokenConfigured"
    | "issuesFetchError"
    | "recentIssues"
    | "deepLinks"
  >,
): OpsSentryTip[] {
  const tips: OpsSentryTip[] = [];
  if (!report.dsnConfigured) {
    tips.push({
      id: "dsn-missing",
      severity: "action",
      title: "DSN unset — errors only in Vercel logs",
      detail:
        "Set SENTRY_DSN and/or NEXT_PUBLIC_SENTRY_DSN on this deployment, then redeploy. Values stay in Vercel.",
    });
  }

  if (report.issuesFetchError) {
    tips.push({
      id: "issues-api-error",
      severity: "warn",
      title: "Issues API failed",
      detail: report.issuesFetchError,
    });
  }

  if (report.dsnConfigured && !report.orgConfigured) {
    tips.push({
      id: "org-missing",
      severity: "warn",
      title: "Add SENTRY_ORG for requestId deep links",
      detail:
        "Capture still works. Paste a toast Reference id here only after org + project are set.",
    });
  }

  const unresolved = report.recentIssues?.length ?? 0;
  if (unresolved > 0) {
    tips.push({
      id: "unresolved-issues",
      severity: "warn",
      title: `${unresolved} unresolved issue${unresolved === 1 ? "" : "s"}`,
      detail: "Triage them in Sentry.",
      href: report.deepLinks.issuesUnresolved ?? undefined,
      cta: "Open unresolved",
    });
  }

  const rank = { action: 0, warn: 1, info: 2 } as const;
  return tips.toSorted((a, b) => {
    const delta = rank[a.severity] - rank[b.severity];
    if (delta !== 0) return delta;
    return a.id.localeCompare(b.id);
  });
}

export function isValidOpsRequestIdQuery(raw: string): boolean {
  const id = raw.trim();
  if (id.length < 8 || id.length > 64) return false;
  return /^[a-zA-Z0-9_-]+$/.test(id);
}
