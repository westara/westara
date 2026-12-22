import { describe, expect, it } from "vitest";

import {
  auditExportFilename,
  buildAuditExportCsv,
  escapeCsvCell,
} from "@/lib/ops/audit-export-shared";

describe("escapeCsvCell", () => {
  it("quotes values with commas", () => {
    expect(escapeCsvCell("a,b")).toBe('"a,b"');
  });

  it("escapes embedded quotes", () => {
    expect(escapeCsvCell('say "hi"')).toBe('"say ""hi"""');
  });

  it("neutralizes formula-leading values", () => {
    expect(escapeCsvCell("=1+1")).toBe("'=1+1");
    expect(escapeCsvCell("@evil")).toBe("'@evil");
    expect(escapeCsvCell("-2+3")).toBe("'-2+3");
    expect(escapeCsvCell("=a,b")).toBe('"\'=a,b"');
    expect(escapeCsvCell("-42")).toBe("-42");
    expect(escapeCsvCell("2026-01-01T00:00:00Z")).toBe("2026-01-01T00:00:00Z");
  });
});

describe("buildAuditExportCsv", () => {
  it("renders header and rows", () => {
    const csv = buildAuditExportCsv([
      {
        id: 1,
        createdAt: "2026-07-12T10:00:00.000Z",
        action: "ops.audit_export",
        actorUserId: "user-1",
        actorEmail: "ops@example.com",
        entityType: null,
        entityId: null,
        metadata: { rowCount: 2 },
      },
    ]);

    expect(csv).toContain("id,created_at,action");
    expect(csv).toContain("ops.audit_export");
    expect(csv).toContain('"{""rowCount"":2}"');
  });
});

describe("auditExportFilename", () => {
  it("uses a stable prefix", () => {
    expect(auditExportFilename(new Date("2026-07-12T10:15:30.000Z"))).toMatch(
      /^captain-ops-audit-/,
    );
  });
});
