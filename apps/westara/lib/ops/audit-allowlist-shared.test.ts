import { describe, expect, it } from "vitest";

import {
  type AuditAllowlistFile,
  auditFindingsConsistencyError,
  dedupeAuditFindings,
  findingsFromPnpmAuditJson,
  highCriticalCountFromAuditMetadata,
  isFindingAllowlisted,
  partitionAuditFindings,
} from "./audit-allowlist-shared";

const allowlist: AuditAllowlistFile = {
  version: 1,
  enforceHighAndCritical: true,
  entries: [
    {
      ghsa: "GHSA-4r6h-8v6p-xvw6",
      package: "example-vuln-pkg",
      reason: "unit-test fixture entry",
      acceptedAt: "2026-08-04",
    },
  ],
};

describe("audit-allowlist-shared", () => {
  it("matches by GHSA case-insensitively", () => {
    expect(
      isFindingAllowlisted(
        {
          severity: "high",
          package: "example-vuln-pkg",
          title: "x",
          ghsa: "ghsa-4r6h-8v6p-xvw6",
        },
        allowlist.entries,
      ),
    ).toBe(true);
  });

  it("partitions blocking vs allowed", () => {
    const findings = [
      {
        severity: "high",
        package: "example-vuln-pkg",
        title: "proto",
        ghsa: "GHSA-4r6h-8v6p-xvw6",
      },
      {
        severity: "critical",
        package: "@auth/core",
        title: "homoglyph",
        ghsa: "GHSA-7rqj-j65f-68wh",
      },
      {
        severity: "moderate",
        package: "foo",
        title: "m",
      },
    ];
    const { blocking, allowed, ignoredSeverity } = partitionAuditFindings(
      findings,
      allowlist,
    );
    expect(allowed).toHaveLength(1);
    expect(blocking).toHaveLength(1);
    expect(blocking[0]?.package).toBe("@auth/core");
    expect(ignoredSeverity).toHaveLength(1);
  });

  it("parses pnpm audit json advisories", () => {
    const findings = findingsFromPnpmAuditJson({
      advisories: {
        "1": {
          severity: "high",
          module_name: "example-vuln-pkg",
          title: "Prototype Pollution",
          github_advisory_id: "GHSA-4r6h-8v6p-xvw6",
        },
      },
    });
    expect(findings).toEqual([
      expect.objectContaining({
        package: "example-vuln-pkg",
        ghsa: "GHSA-4r6h-8v6p-xvw6",
      }),
    ]);
  });

  it("detects metadata/findings mismatch (false-green)", () => {
    const raw = {
      metadata: { vulnerabilities: { high: 2, critical: 1, moderate: 0 } },
      advisories: {},
    };
    expect(highCriticalCountFromAuditMetadata(raw)).toBe(3);
    expect(auditFindingsConsistencyError([], raw)).toMatch(/false-green/i);
    expect(
      auditFindingsConsistencyError(
        [{ severity: "high", package: "x", title: "t" }],
        raw,
      ),
    ).toBeNull();
  });

  it("dedupes by GHSA", () => {
    const deduped = dedupeAuditFindings([
      {
        severity: "high",
        package: "brace-expansion",
        title: "a",
        ghsa: "GHSA-AAA",
      },
      {
        severity: "high",
        package: "brace-expansion",
        title: "b",
        ghsa: "GHSA-AAA",
      },
    ]);
    expect(deduped).toHaveLength(1);
  });
});
