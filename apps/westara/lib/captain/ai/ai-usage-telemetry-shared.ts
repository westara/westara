/** Client-safe AI usage telemetry fields stored in audit_log metadata. */

import type { AiUsageTask } from "@/lib/captain/ai/ai-usage-shared";

export type AiUsageTelemetryFields = {
  latencyMs?: number;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  contextChars?: number;
  keySource?: "user" | "env";
  batchIndex?: number;
  batchCount?: number;
};

export type AiUsageRecordInput = {
  task: AiUsageTask;
  model: string;
  /** Default true. False = extra per-call row of an already billed action. */
  billed?: boolean;
} & AiUsageTelemetryFields;

export function coerceTelemetryInt(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  return Math.max(0, Math.round(value));
}

export function parseAiUsageTelemetry(
  metadata: unknown,
): AiUsageTelemetryFields {
  if (!metadata || typeof metadata !== "object") return {};
  const record = metadata as Record<string, unknown>;
  const keySource =
    record.keySource === "user" || record.keySource === "env"
      ? record.keySource
      : undefined;

  const parsed: AiUsageTelemetryFields = {};
  const latencyMs = coerceTelemetryInt(record.latencyMs);
  const promptTokens = coerceTelemetryInt(record.promptTokens);
  const completionTokens = coerceTelemetryInt(record.completionTokens);
  const totalTokens = coerceTelemetryInt(record.totalTokens);
  const contextChars = coerceTelemetryInt(record.contextChars);
  const batchIndex = coerceTelemetryInt(record.batchIndex);
  const batchCount = coerceTelemetryInt(record.batchCount);

  if (latencyMs != null) parsed.latencyMs = latencyMs;
  if (promptTokens != null) parsed.promptTokens = promptTokens;
  if (completionTokens != null) parsed.completionTokens = completionTokens;
  if (totalTokens != null) parsed.totalTokens = totalTokens;
  if (contextChars != null) parsed.contextChars = contextChars;
  if (keySource) parsed.keySource = keySource;
  if (batchIndex != null) parsed.batchIndex = batchIndex;
  if (batchCount != null) parsed.batchCount = batchCount;

  return parsed;
}

export function sumTelemetryField(
  rows: AiUsageTelemetryFields[],
  field: keyof Pick<
    AiUsageTelemetryFields,
    "promptTokens" | "completionTokens" | "totalTokens" | "latencyMs"
  >,
): number {
  return rows.reduce((sum, row) => sum + (row[field] ?? 0), 0);
}

export function averageTelemetryLatency(
  rows: AiUsageTelemetryFields[],
): number | null {
  const samples = rows
    .map((row) => row.latencyMs)
    .filter((v): v is number => v != null && v > 0);
  if (samples.length === 0) return null;
  return Math.round(
    samples.reduce((sum, value) => sum + value, 0) / samples.length,
  );
}
