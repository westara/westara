import { describe, expect, it } from "vitest";

import {
  aiTaskCheckedCredits,
  aiUsageBilledCredits,
  buildAiChatAuditMetadata,
  createAiActionCharge,
} from "@/lib/captain/ai/ai-billing-shared";
import {
  auditRowBilledCredits,
  sumAuditCredits,
} from "@/lib/captain/ai/ai-monthly-credits-shared";
import { aiTaskCreditWeight } from "@/lib/captain/ai/ai-task-registry-shared";
import { AI_USAGE_TASKS } from "@/lib/captain/ai/ai-usage-shared";

const MODELS = [
  "grok-4.3",
  "grok-4-heavy",
  "grok-4.5",
  "grok-4.20-non-reasoning",
  "grok-4.6",
  "grok-4.7",
  "multi-agent-beta",
  "unknown",
];

describe("billing = checked task weight", () => {
  it("every AI task bills exactly the checked weight, on every model", () => {
    for (const task of AI_USAGE_TASKS) {
      const checked = aiTaskCheckedCredits(task);
      expect(checked, task).toBe(aiTaskCreditWeight(task));
      for (const model of MODELS) {
        const meta = buildAiChatAuditMetadata({ task, model });
        expect(meta.billedCredits, `${task}/${model}`).toBe(checked);
        expect(sumAuditCredits([{ metadata: meta }]), `${task}/${model}`).toBe(
          checked,
        );
      }
    }
  });

  it("chat bills 1 credit on any model (estimate is telemetry only)", () => {
    for (const model of MODELS) {
      const meta = buildAiChatAuditMetadata({ task: "chat", model });
      expect(meta.billedCredits, model).toBe(1);
      expect(auditRowBilledCredits(meta), model).toBe(1);
    }
    const heavy = buildAiChatAuditMetadata({
      task: "chat",
      model: "grok-4-heavy",
    });
    expect(heavy.modelCostEstimateCredits).toBe(5);
    expect(heavy.estimatedCredits).toBeUndefined();
    expect(sumAuditCredits([{ metadata: heavy }])).toBe(1);
  });

  it("soft-fail rows still bill the checked weight", () => {
    const meta = buildAiChatAuditMetadata({
      task: "insights",
      model: "grok-4.3",
      softFail: true,
    });
    expect(meta.softFail).toBe(true);
    expect(meta.billedCredits).toBe(1);
  });

  it("billed:false rows carry 0 credits and the pool ignores them", () => {
    expect(aiUsageBilledCredits("stock_intelligence", false)).toBe(0);
    const extra = buildAiChatAuditMetadata({
      task: "stock_intelligence",
      model: "grok-4-heavy",
      billed: false,
    });
    expect(extra.billedCredits).toBe(0);
    expect(sumAuditCredits([{ metadata: extra }])).toBe(0);
  });
});

describe("createAiActionCharge", () => {
  it("bills the first call only", () => {
    const charge = createAiActionCharge("bank_csv");
    expect(charge.checkedCredits).toBe(3);
    expect(charge.charged).toBe(false);
    expect(charge.takeBilled()).toBe(true);
    expect(charge.charged).toBe(true);
    expect(charge.takeBilled()).toBe(false);
    expect(charge.takeBilled()).toBe(false);
  });

  it("stock intel with 3 symbols sums to 5 once", () => {
    const charge = createAiActionCharge("stock_intelligence");
    const rows = ["AAPL", "MSFT", "NVDA"].map(() => ({
      metadata: buildAiChatAuditMetadata({
        task: "stock_intelligence",
        model: "grok-4-heavy",
        billed: charge.takeBilled(),
      }),
    }));
    expect(rows.map((r) => r.metadata.billedCredits)).toEqual([5, 0, 0]);
    expect(sumAuditCredits(rows)).toBe(5);
  });

  it("bank CSV with 3 chunks sums to 3 once", () => {
    const charge = createAiActionCharge("bank_csv");
    const rows = [1, 2, 3].map((batchIndex) => ({
      metadata: buildAiChatAuditMetadata({
        task: "bank_csv",
        model: "grok-4.3",
        batchIndex,
        batchCount: 3,
        billed: charge.takeBilled(),
      }),
    }));
    expect(sumAuditCredits(rows)).toBe(3);
  });
});

describe("auditRowBilledCredits (pool reader)", () => {
  it("prefers billedCredits, then the task weight, then 1 (never estimatedCredits)", () => {
    expect(
      auditRowBilledCredits({ billedCredits: 1, estimatedCredits: 5 }),
    ).toBe(1);
    expect(auditRowBilledCredits({ billedCredits: 0 })).toBe(0);
    expect(auditRowBilledCredits({ estimatedCredits: 2 })).toBe(1);
    expect(auditRowBilledCredits({ task: "chat", estimatedCredits: 5 })).toBe(
      1,
    );
    expect(
      auditRowBilledCredits({ task: "bank_csv", estimatedCredits: 5 }),
    ).toBe(3);
    expect(auditRowBilledCredits({ modelCostEstimateCredits: 5 })).toBe(1);
    expect(auditRowBilledCredits(null)).toBe(1);
  });
});
