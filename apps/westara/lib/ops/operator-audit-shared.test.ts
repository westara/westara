import { describe, expect, it } from "vitest";

import {
  resolveOperatorAuditEntityId,
  sanitizeSupportSignalMessage,
  summarizeAuditMetadata,
} from "@/lib/ops/operator-audit-shared";

describe("summarizeAuditMetadata", () => {
  it("summarizes known fields", () => {
    const { summary } = summarizeAuditMetadata({
      resultCount: 3,
      plan: "saas_pro",
    });
    expect(summary).toContain("3 results");
    expect(summary).toContain("saas_pro");
  });

  it("summarizes tenant payment timeline views", () => {
    const { summary } = summarizeAuditMetadata({
      includePayments: true,
    });
    expect(summary).toBe("payments");
  });

  it("summarizes archived payment timeline views", () => {
    const { summary } = summarizeAuditMetadata({
      archived: true,
      archiveId: "22222222-2222-4222-8222-222222222222",
    });
    expect(summary).toBe("archived");
  });

  it("summarizes an Art. 21 automatic-AI change", () => {
    const { summary } = summarizeAuditMetadata({
      previousAiAutoDisabled: false,
      aiAutoDisabled: true,
      reason: "Widerspruch Art. 21",
    });
    expect(summary).toContain("was on");
    expect(summary).toContain("automatic AI off");
    expect(summary).toContain("Widerspruch Art. 21");
  });

  it("summarizes tenant delete metadata", () => {
    const { summary } = summarizeAuditMetadata({
      householdDeleted: true,
      ownerAccountDeleted: true,
      orphanOwner: true,
      ownerEmail: "nina@example.com",
    });
    expect(summary).toContain("household deleted");
    expect(summary).toContain("owner account deleted");
    expect(summary).toContain("account-only wipe");
    expect(summary).toContain("nina@example.com");
  });

  it("summarizes payment infra probe metadata", () => {
    const { summary } = summarizeAuditMetadata({
      status: "error",
      anyProbed: true,
      tlsInsecure: false,
      targets: [
        { id: "btcpay", status: "error", latencyMs: 12 },
        { id: "starttunnel", status: "skipped", latencyMs: null },
        { id: "electrs", status: "skipped", latencyMs: null },
      ],
    });
    expect(summary).toContain("infra error");
    expect(summary).toContain("btcpay:error");
    expect(summary).not.toMatch(/secret|token/i);
  });

  it("does not treat arbitrary status+targets as infra probe", () => {
    const { summary } = summarizeAuditMetadata({
      status: "ok",
      targets: [{ id: "noise" }],
    });
    expect(summary).not.toContain("infra");
  });

  it("summarizes notes draft send metadata", () => {
    const { summary } = summarizeAuditMetadata({
      subject: "A quieter Overview",
      recipientCount: 4,
      sentCount: 3,
      skippedCount: 1,
      failedCount: 0,
    });
    expect(summary).toContain("3 sent");
    expect(summary).toContain("1 skipped");
    expect(summary).toContain("4 recipients");
    expect(summary).toContain("A quieter Overview");
    expect(summary).not.toContain("failed");
  });

  it("summarizes staff dogfood data.* metadata", () => {
    const { summary } = summarizeAuditMetadata({
      category: "groceries",
      date: "2026-08-12",
      flow: "expense",
      createdCount: 4,
    });
    expect(summary).toContain("groceries");
    expect(summary).toContain("2026-08-12");
    expect(summary).toContain("expense");
    expect(summary).toContain("4 created");
  });
});

describe("resolveOperatorAuditEntityId", () => {
  it("keeps uuids and drops platform slugs", () => {
    expect(
      resolveOperatorAuditEntityId("22222222-2222-4222-8222-222222222222"),
    ).toBe("22222222-2222-4222-8222-222222222222");
    expect(resolveOperatorAuditEntityId("legal_operator")).toBeNull();
    expect(resolveOperatorAuditEntityId("runtime_settings")).toBeNull();
    expect(resolveOperatorAuditEntityId("")).toBeNull();
  });
});

describe("sanitizeSupportSignalMessage", () => {
  it("rejects stack-like messages", () => {
    expect(sanitizeSupportSignalMessage("Error at Module.run")).toBeNull();
  });

  it("truncates long safe messages", () => {
    const msg = sanitizeSupportSignalMessage("a".repeat(200));
    expect(msg?.endsWith("…")).toBe(true);
  });
});
