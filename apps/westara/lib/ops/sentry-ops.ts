import "server-only";

import { logger } from "@/lib/logger";
import { resolveSentryEnvironment } from "@/lib/observability/sentry-options-shared";
import {
  buildSentryIssuePermalink,
  buildSentryIssuesSearchUrl,
  buildSentryProjectUrl,
  deriveSentryOpsStatus,
  type OpsSentryIssueSummary,
  type OpsSentryPostureReport,
  resolveSentryRegionHost,
} from "@/lib/ops/sentry-ops-shared";

function envTrim(name: string): string | null {
  const v = process.env[name]?.trim();
  return v || null;
}

type SentryApiIssue = {
  id?: string;
  shortId?: string;
  title?: string;
  culprit?: string;
  count?: string | number;
  userCount?: number;
  lastSeen?: string;
  level?: string;
  permalink?: string;
};

async function fetchRecentUnresolvedIssues(input: {
  regionHost: string;
  orgSlug: string;
  projectSlug: string;
  authToken: string;
  limit: number;
}): Promise<{ issues: OpsSentryIssueSummary[]; error: string | null }> {
  const host = resolveSentryRegionHost(input.regionHost);
  const url = new URL(
    `https://${host}/api/0/projects/${encodeURIComponent(input.orgSlug)}/${encodeURIComponent(input.projectSlug)}/issues/`,
  );
  url.searchParams.set("query", "is:unresolved");
  url.searchParams.set("limit", String(input.limit));
  url.searchParams.set("sort", "date");

  try {
    const res = await fetch(url.toString(), {
      headers: {
        Authorization: `Bearer ${input.authToken}`,
        Accept: "application/json",
      },
      // Ops panel refresh — avoid caching stale open issues forever
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      const snippet = text.slice(0, 120).replace(/\s+/g, " ");
      return {
        issues: [],
        error: `HTTP ${res.status}${snippet ? `: ${snippet}` : ""}`,
      };
    }
    const body = (await res.json()) as SentryApiIssue[];
    if (!Array.isArray(body)) {
      return { issues: [], error: "Unexpected Issues API payload" };
    }
    const issues: OpsSentryIssueSummary[] = body.map((row) => {
      const id = String(row.id ?? "");
      return {
        id,
        shortId: String(row.shortId ?? id),
        title: String(row.title ?? "Untitled"),
        culprit: row.culprit ? String(row.culprit) : null,
        count: String(row.count ?? "0"),
        userCount: typeof row.userCount === "number" ? row.userCount : 0,
        lastSeen: String(row.lastSeen ?? ""),
        level: row.level ? String(row.level) : null,
        permalink:
          (row.permalink ? String(row.permalink) : null) ||
          buildSentryIssuePermalink({
            regionHost: host,
            orgSlug: input.orgSlug,
            issueId: id,
          }),
      };
    });
    return { issues, error: null };
  } catch (err) {
    const message = err instanceof Error ? err.message : "fetch failed";
    logger.warn("ops.sentry.issues_fetch_failed", { message });
    return { issues: [], error: message };
  }
}

/** Build Ops Sentry posture (no DSN values in output). */
export async function buildOpsSentryPostureReport(): Promise<OpsSentryPostureReport> {
  const publicDsn = envTrim("NEXT_PUBLIC_SENTRY_DSN");
  const serverDsn = envTrim("SENTRY_DSN");
  const authToken = envTrim("SENTRY_AUTH_TOKEN");
  const orgSlug = envTrim("SENTRY_ORG");
  const projectSlug = envTrim("SENTRY_PROJECT");
  // Same resolver as Sentry.init, so Ops shows the tag events really carry.
  const environment = resolveSentryEnvironment();
  const regionHost = resolveSentryRegionHost(envTrim("SENTRY_HOST"));

  const dsnConfigured = Boolean(publicDsn || serverDsn);
  const orgConfigured = Boolean(orgSlug);
  const projectConfigured = Boolean(projectSlug);
  const authTokenConfigured = Boolean(authToken);

  let recentIssues: OpsSentryIssueSummary[] | null = null;
  let issuesFetchError: string | null = null;

  if (authToken && orgSlug && projectSlug) {
    const fetched = await fetchRecentUnresolvedIssues({
      regionHost,
      orgSlug,
      projectSlug,
      authToken,
      limit: 12,
    });
    recentIssues = fetched.issues;
    issuesFetchError = fetched.error;
  }

  const { status, detail } = deriveSentryOpsStatus({
    dsnConfigured,
    orgConfigured,
    authTokenConfigured,
    issuesFetchError,
  });

  const notes = [
    "A toast Reference id is the requestId tag in Sentry.",
    "Session Replay and the Sentry feedback widget stay off.",
    "Uptime is the UptimeRobot link. This list is process errors only.",
  ];

  return {
    generatedAt: new Date().toISOString(),
    status,
    detail,
    dsnConfigured,
    publicDsnConfigured: Boolean(publicDsn),
    serverDsnConfigured: Boolean(serverDsn),
    authTokenConfigured,
    orgConfigured,
    projectConfigured,
    orgSlug,
    projectSlug,
    environment,
    regionHost,
    deepLinks: {
      issuesUnresolved: buildSentryIssuesSearchUrl({
        regionHost,
        orgSlug,
        projectSlug,
        query: "is:unresolved",
      }),
      issuesAll: buildSentryIssuesSearchUrl({
        regionHost,
        orgSlug,
        projectSlug,
      }),
      project: buildSentryProjectUrl({
        regionHost,
        orgSlug,
        projectSlug,
      }),
    },
    recentIssues,
    issuesFetchError,
    notes,
  };
}
