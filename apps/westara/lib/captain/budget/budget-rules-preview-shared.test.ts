import { describe, expect, it } from "vitest";

import {
  BUDGET_RULE_MATCH_LIST_SNIPPET_MAX,
  budgetRuleFormMountKey,
  budgetRuleHistoryToReload,
  budgetRuleMatchPreviewCompactLabel,
  budgetRuleMatchPreviewDetail,
  budgetRuleMatchPreviewDisplay,
} from "@/lib/captain/budget/budget-rules-preview-shared";
import { payeeMatchesRule } from "@/lib/captain/budget/budget-rules-shared";

describe("budget rule match preview", () => {
  it("keeps spaces in the needle as a contiguous phrase", () => {
    const stored =
      "Stadtwerke Verkehrsgesellschaft\nAbo 123456-2-082026-1 V-123456-2";
    expect(payeeMatchesRule(stored, "abo 123456")).toBe(true);
    expect(payeeMatchesRule("Abo 123456-2-082026-1", "abo 123456")).toBe(true);
    expect(payeeMatchesRule("Abo 999999 monthly", "abo 123456")).toBe(false);
    expect(payeeMatchesRule("abo something else", "abo 123456")).toBe(false);
  });

  it("surfaces remittance when the Empfänger hid a multi-word needle", () => {
    const stadtwerke =
      "Stadtwerke Verkehrsgesellschaft mbH\nAbo 123456-2-082026-1 V-123456-2";
    const hidden = budgetRuleMatchPreviewDisplay(stadtwerke, "abo 123456");
    expect(hidden.title).toMatch(/Stadtwerke/i);
    expect(hidden.title).not.toMatch(/123456/);
    expect(hidden.matchSnippet).toMatch(/Abo 123456/i);

    const remittanceTitle = budgetRuleMatchPreviewDisplay(
      "Abo 123456-2-082026-1 V-123456-2",
      "abo 123456",
    );
    expect(remittanceTitle.title).toMatch(/Abo 123456/i);
    expect(remittanceTitle.matchSnippet).toBeNull();

    const compact = budgetRuleMatchPreviewCompactLabel(
      stadtwerke,
      "abo 123456",
      22,
    );
    expect(compact).toMatch(/Stadtwerke/i);
    expect(compact).toMatch(/Abo 123456/i);
  });

  it("keeps EREF on the remittance line instead of clipping at the last space", () => {
    const payee = "Purchase\npayment at airbnb eref:ABC123XYZ999888777666555";
    const hidden = budgetRuleMatchPreviewDisplay(payee, "airbnb", {
      snippetMaxLen: 40,
    });
    expect(hidden.title).toMatch(/Purchase/i);
    expect(hidden.remittance).toMatch(/eref:ABC123/i);
    expect(hidden.remittance).not.toMatch(/airbnb…$/);

    const list = budgetRuleMatchPreviewDisplay(payee, "airbnb", {
      snippetMaxLen: BUDGET_RULE_MATCH_LIST_SNIPPET_MAX,
    });
    expect(list.remittance).toMatch(/eref:ABC123XYZ999888777666555/i);
    expect(budgetRuleMatchPreviewDetail(list)).toMatch(/eref:ABC123/i);
  });

  it("still shows remittance when the Empfänger already matched the needle", () => {
    const preview = budgetRuleMatchPreviewDisplay(
      "Airbnb Dublin\nEREF:999888777666",
      "airbnb",
    );
    expect(preview.title).toMatch(/Airbnb/i);
    expect(preview.matchSnippet).toBeNull();
    expect(preview.remittance).toMatch(/EREF:999888777666/i);
    expect(budgetRuleMatchPreviewDetail(preview)).toMatch(/EREF:999888777666/i);
  });
});

describe("budgetRuleFormMountKey", () => {
  it("changes when opening Add after Edit so the create form remounts empty", () => {
    expect(
      budgetRuleFormMountKey({
        open: true,
        instanceId: 1,
        mode: "edit",
        ruleId: "rule-a",
      }),
    ).toBe("1:edit:rule-a");
    expect(
      budgetRuleFormMountKey({
        open: true,
        instanceId: 2,
        mode: "create",
        ruleId: null,
      }),
    ).toBe("2:create:new");
    expect(
      budgetRuleFormMountKey({
        open: false,
        instanceId: 2,
        mode: "create",
      }),
    ).toBe("closed");
  });
});

describe("budgetRuleHistoryToReload", () => {
  const saved = { id: "rule-a", payeeContains: "rewe" };
  const other = { id: "rule-b", payeeContains: "amazon" };

  it("returns the saved row when that rule's history is open", () => {
    expect(
      budgetRuleHistoryToReload({
        previewRuleId: "rule-a",
        saved,
        rules: [other],
      }),
    ).toEqual(saved);
  });

  it("returns the open history row when a different rule was saved", () => {
    expect(
      budgetRuleHistoryToReload({
        previewRuleId: "rule-b",
        saved,
        rules: [saved, other],
      }),
    ).toEqual(other);
  });

  it("skips reload when no history panel is open", () => {
    expect(
      budgetRuleHistoryToReload({
        previewRuleId: null,
        saved,
        rules: [saved],
      }),
    ).toBeNull();
  });
});
