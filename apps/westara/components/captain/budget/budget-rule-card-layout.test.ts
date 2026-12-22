import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { westaraAppRoot } from "@/lib/monorepo-root";

const cardSource = readFileSync(
  path.join(westaraAppRoot(), "components/captain/budget/budget-rule-card.tsx"),
  "utf8",
);

describe("budget rule card phone title", () => {
  it("keeps the match needle on the title line and the both-directions fact in the meta line", () => {
    expect(cardSource).toContain("title={rule.payeeContains}");
    expect(cardSource).toContain('"budget-rule-cross-flow"');
    expect(cardSource).not.toContain("budget-rule-cross-flow-pill");
    expect(cardSource).toContain(
      "[flowMeta, portemonnaieRule ? null : crossFlowLabel]",
    );
    const titleLine = cardSource.slice(
      cardSource.indexOf("title={rule.payeeContains}"),
      cardSource.indexOf("Grey line only when"),
    );
    expect(titleLine).not.toContain("crossFlowLabel");
  });

  it("keeps markers and actions in fixed columns off the title line", () => {
    const titleLine = cardSource.slice(
      cardSource.indexOf("title={rule.payeeContains}"),
      cardSource.indexOf("Grey line only when"),
    );
    expect(titleLine).not.toContain("budget-rule-overlap-pill");
    expect(titleLine).not.toContain("budget-rule-duplicate-pill");
    expect(cardSource).toContain('data-testid="budget-rule-actions"');
    // Source ("Learned", "Created by you") is shown in the edit sheet only.
    expect(cardSource).not.toContain("form.sourceLabel");
    // Income / expense is a mark in its own column, not a grey-line word.
    expect(cardSource).toContain('data-testid="budget-rule-flow-mark"');
    expect(cardSource).not.toContain("chipFlowLabel(rule.flow);\n  // Lead");
  });
});
