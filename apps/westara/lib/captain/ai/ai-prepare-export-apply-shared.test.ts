import { describe, expect, it } from "vitest";

import { parseActionProposal } from "@/lib/captain/ai/ai-action-proposal-shared";
import { prepareExportApplyPlan } from "@/lib/captain/ai/ai-prepare-export-apply-shared";

const prepareExport = parseActionProposal({
  id: "pe:json",
  kind: "prepare_export",
  title: "Prepare JSON export",
  preview: { count: 1, from: "JSON", sampleIds: [] },
  applyPath: "/api/settings/export",
  payload: { kind: "json" },
});

describe("prepareExportApplyPlan", () => {
  it("plans Confirm against GET /api/settings/export without another member id", () => {
    expect(prepareExportApplyPlan(prepareExport)).toEqual({
      method: "GET",
      path: "/api/settings/export",
    });
    expect(prepareExportApplyPlan(prepareExport)?.path).not.toMatch(
      /person=[0-9a-f-]{36}/i,
    );
  });

  it("does not plan Apply for mark_attribution or other kinds", () => {
    const attribution = parseActionProposal({
      id: "p-attr",
      kind: "mark_attribution",
      title: "Attribution",
      preview: { count: 1, sampleIds: ["a1"] },
      applyPath: "/api/settings/accounts",
      payload: { accountId: "acc-1", attribution: "mine" },
    });
    expect(prepareExportApplyPlan(attribution)).toBeNull();
  });
});
