import { describe, expect, it } from "vitest";

import {
  formatMigrateDeploySummaryLine,
  formatMigrateReadFailure,
  planMigrateDeploySummary,
} from "../../../../scripts/migrate-deploy-summary";

const ENTRIES = [
  { tag: "0186_mcp_connector_captain_app", when: 100 },
  { tag: "0187_mcp_client_redirects", when: 200 },
  { tag: "0188_mcp_grok_redirects", when: 300 },
] as const;

describe("formatMigrateDeploySummaryLine", () => {
  it("reports how many migrations were applied and the latest tag", () => {
    expect(formatMigrateDeploySummaryLine(2, "0188_mcp_grok_redirects")).toBe(
      "[migrate-deploy] applied 2 migration(s), latest 0188_mcp_grok_redirects",
    );
  });

  it("reports up to date when nothing was applied", () => {
    expect(formatMigrateDeploySummaryLine(0, "0188_mcp_grok_redirects")).toBe(
      "[migrate-deploy] up to date, latest 0188_mcp_grok_redirects",
    );
  });

  it("keeps one migration on the same migration(s) wording", () => {
    expect(formatMigrateDeploySummaryLine(1, "0188_mcp_grok_redirects")).toBe(
      "[migrate-deploy] applied 1 migration(s), latest 0188_mcp_grok_redirects",
    );
  });

  it("drops a tag that is not a journal name", () => {
    const line = formatMigrateDeploySummaryLine(
      1,
      "https://user:secret@ep-example.neon.tech/neondb",
    );
    expect(line).toBe("[migrate-deploy] applied 1 migration(s), latest none");
    expect(line).not.toMatch(/postgres|https?:|@|neon\.tech/i);
  });

  it("uses none when there is no tag", () => {
    expect(formatMigrateDeploySummaryLine(0, null)).toBe(
      "[migrate-deploy] up to date, latest none",
    );
  });
});

describe("formatMigrateReadFailure", () => {
  it("includes a SQLSTATE and drops the driver message", () => {
    const cause = Object.assign(
      new Error(
        "password authentication failed for user neondb_owner postgresql://neondb_owner:secret@ep-example.neon.tech/neondb",
      ),
      { code: "28P01" },
    );
    const wrapped = new Error("Failed query: select 1");
    wrapped.cause = cause;
    const line = formatMigrateReadFailure(wrapped);
    expect(line).toBe(
      "[migrate-deploy] could not read applied migrations (28P01)",
    );
    expect(line).not.toMatch(/postgres|secret|neon\.tech|password/i);
  });

  it("stays generic when the failure has no SQLSTATE", () => {
    expect(formatMigrateReadFailure(new Error("socket hang up"))).toBe(
      "[migrate-deploy] could not read applied migrations",
    );
  });
});

describe("planMigrateDeploySummary", () => {
  it("counts journal rows after the latest applied created_at", () => {
    expect(planMigrateDeploySummary(ENTRIES, 100)).toEqual({
      applied: 2,
      latestTag: "0188_mcp_grok_redirects",
    });
  });

  it("is up to date when the latest row matches the last journal when", () => {
    expect(planMigrateDeploySummary(ENTRIES, 300)).toEqual({
      applied: 0,
      latestTag: "0188_mcp_grok_redirects",
    });
  });

  it("treats a created_at past the journal as already applied", () => {
    expect(planMigrateDeploySummary(ENTRIES, 999)).toEqual({
      applied: 0,
      latestTag: "0188_mcp_grok_redirects",
    });
  });

  it("counts the whole journal when no migration row exists", () => {
    expect(planMigrateDeploySummary(ENTRIES, null)).toEqual({
      applied: 3,
      latestTag: "0188_mcp_grok_redirects",
    });
  });
});
