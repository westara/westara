import { describe, expect, it } from "vitest";
import { actorAiScope } from "@/lib/captain/ai/ai-scope-shared";
import { executeAiReadTool } from "@/lib/captain/ai/ai-tools";

const monthWealth = {
  topic: "month-wealth-change" as const,
  monthDelta: 1840,
  investmentPnl: 1120,
  income: 1400,
  expense: 680,
  residual: 0,
  residualKind: "none" as const,
  investmentDrivers: ["ETF"],
  netWorth: 44_200,
  year: 2026,
  month: 8,
};

describe("executeAiReadTool", () => {
  const scope = actorAiScope("user-1");
  const period = { year: 2026, month: 8 };

  it("runs explain_kpi", async () => {
    const result = await executeAiReadTool(
      "explain_kpi",
      monthWealth,
      scope,
      period,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.tool).toBe("explain_kpi");
    if (result.tool !== "explain_kpi") return;
    expect(result.output.parts.map((part) => part.id)).toEqual([
      "investment",
      "income",
      "expense",
    ]);
  });

  it("refuses unknown tools", async () => {
    const result = await executeAiReadTool("buy_stock", {}, scope, period);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe("cant_see");
    expect(result).not.toHaveProperty("message");
  });
});
