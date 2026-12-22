import { describe, expect, it } from "vitest";

import {
  buildSentryIssuePermalink,
  buildSentryIssuesSearchUrl,
  buildSentryOpsTips,
  buildSentryProjectUrl,
  buildSentryRequestIdSearchUrl,
  deriveSentryOpsStatus,
  isValidOpsRequestIdQuery,
  pickSentryNextAction,
  resolveSentryRegionHost,
} from "./sentry-ops-shared";

describe("sentry-ops-shared", () => {
  it("builds issues search with requestId", () => {
    const url = buildSentryRequestIdSearchUrl({
      orgSlug: "westara",
      requestId: "abc12345xyz",
      projectSlug: "westara",
    });
    expect(url).toContain("organizations/westara/issues/");
    expect(url).toContain("requestId%3Aabc12345xyz");
    expect(url).toContain("project=westara");
  });

  it("returns null without org", () => {
    expect(
      buildSentryIssuesSearchUrl({ orgSlug: null, query: "is:unresolved" }),
    ).toBeNull();
    expect(
      buildSentryProjectUrl({ orgSlug: "x", projectSlug: null }),
    ).toBeNull();
  });

  it("builds issue permalink", () => {
    expect(
      buildSentryIssuePermalink({ orgSlug: "westara", issueId: "12345" }),
    ).toBe("https://sentry.io/organizations/westara/issues/12345/");
  });

  it("normalizes region host", () => {
    expect(resolveSentryRegionHost("https://de.sentry.io/")).toBe(
      "de.sentry.io",
    );
    expect(resolveSentryRegionHost(null)).toBe("sentry.io");
  });

  it("derives posture status", () => {
    expect(
      deriveSentryOpsStatus({
        dsnConfigured: false,
        orgConfigured: false,
        authTokenConfigured: false,
        issuesFetchError: null,
      }).status,
    ).toBe("warn");
    expect(
      deriveSentryOpsStatus({
        dsnConfigured: true,
        orgConfigured: true,
        authTokenConfigured: true,
        issuesFetchError: null,
      }).status,
    ).toBe("ok");
  });

  it("ranks missing DSN as next action", () => {
    const tips = buildSentryOpsTips({
      dsnConfigured: false,
      orgConfigured: false,
      authTokenConfigured: false,
      issuesFetchError: null,
      recentIssues: null,
      deepLinks: {
        issuesUnresolved: null,
        issuesAll: null,
        project: null,
      },
    });
    expect(pickSentryNextAction(tips)?.id).toBe("dsn-missing");
  });

  it("points unresolved issues at sentry.io", () => {
    const tips = buildSentryOpsTips({
      dsnConfigured: true,
      orgConfigured: true,
      authTokenConfigured: true,
      issuesFetchError: null,
      recentIssues: [
        {
          id: "1",
          shortId: "W-1",
          title: "boom",
          culprit: null,
          count: "3",
          userCount: 1,
          lastSeen: "2026-09-14T10:00:00.000Z",
          level: "error",
          permalink: "https://sentry.io/x",
        },
      ],
      deepLinks: {
        issuesUnresolved: "https://sentry.io/unresolved",
        issuesAll: null,
        project: null,
      },
    });
    expect(pickSentryNextAction(tips)?.id).toBe("unresolved-issues");
    expect(pickSentryNextAction(tips)?.href).toBe(
      "https://sentry.io/unresolved",
    );
  });

  it("validates requestId query shape", () => {
    expect(isValidOpsRequestIdQuery("abc12345")).toBe(true);
    expect(isValidOpsRequestIdQuery("short")).toBe(false);
    expect(isValidOpsRequestIdQuery("bad id!")).toBe(false);
  });
});
