import { describe, expect, it } from "vitest";

import {
  averageTelemetryLatency,
  parseAiUsageTelemetry,
  sumTelemetryField,
} from "@/lib/captain/ai/ai-usage-telemetry-shared";

describe("ai-usage-telemetry-shared", () => {
  it("parses telemetry fields from audit metadata", () => {
    const telemetry = parseAiUsageTelemetry({
      promptTokens: 100,
      completionTokens: 40,
      latencyMs: 900,
      keySource: "env",
      batchIndex: 2,
      batchCount: 3,
    });

    expect(telemetry.promptTokens).toBe(100);
    expect(telemetry.keySource).toBe("env");
    expect(telemetry.batchIndex).toBe(2);
  });

  it("sums and averages telemetry samples", () => {
    const rows = [
      { promptTokens: 100, latencyMs: 1000 },
      { promptTokens: 200, latencyMs: 2000 },
    ];

    expect(sumTelemetryField(rows, "promptTokens")).toBe(300);
    expect(averageTelemetryLatency(rows)).toBe(1500);
  });
});
