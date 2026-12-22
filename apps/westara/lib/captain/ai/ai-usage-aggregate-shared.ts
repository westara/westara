import type {
  AiUsageDailyRow,
  AiUsageHouseholdRow,
  AiUsageMetadataParsed,
  AiUsageReport,
} from "@/lib/captain/ai/ai-usage-admin-shared";
import {
  emptyKeySourceCounts,
  emptyTaskCounts,
  parseAiFailureMetadata,
  parseAiUsageMetadata,
  utcDayKey,
} from "@/lib/captain/ai/ai-usage-admin-shared";
import type { AiUsageTelemetryFields } from "@/lib/captain/ai/ai-usage-telemetry-shared";
import {
  averageTelemetryLatency,
  sumTelemetryField,
} from "@/lib/captain/ai/ai-usage-telemetry-shared";

export type AiUsageAuditRow = {
  userId: string;
  metadata: unknown;
  createdAt: Date;
  action?: "ai_chat" | "ai_chat_failed";
};

export type HouseholdLookup = {
  id: string;
  name: string;
  ownerId: string;
  planId: string | null;
};

export function buildUserHouseholdMap(
  households: HouseholdLookup[],
  memberships: Array<{ userId: string; householdId: string }>,
): Map<string, string> {
  const byId = new Map(households.map((h) => [h.id, h]));
  const userToHousehold = new Map<string, string>();

  for (const household of households) {
    userToHousehold.set(household.ownerId, household.id);
  }

  for (const membership of memberships) {
    if (!userToHousehold.has(membership.userId)) {
      userToHousehold.set(membership.userId, membership.householdId);
    }
  }

  for (const [userId, householdId] of userToHousehold) {
    if (!byId.has(householdId)) {
      userToHousehold.delete(userId);
    }
  }

  return userToHousehold;
}

type MutableHouseholdAgg = {
  householdId: string;
  messageCount: number;
  estimatedCredits: number;
  modelCostEstimateCredits: number;
  byTask: ReturnType<typeof emptyTaskCounts>;
  byModel: Record<string, number>;
  lastActivityAt: Date | null;
};

function hasTelemetrySample(telemetry: AiUsageTelemetryFields): boolean {
  return (
    telemetry.promptTokens != null ||
    telemetry.completionTokens != null ||
    telemetry.latencyMs != null
  );
}

function bumpKeySource(
  counts: ReturnType<typeof emptyKeySourceCounts>,
  keySource: "user" | "env" | undefined,
): void {
  if (keySource === "user") counts.user += 1;
  else if (keySource === "env") counts.env += 1;
  else counts.unknown += 1;
}

export function aggregateAiUsageReport(input: {
  windowDays: number;
  platformGrokEnabled: boolean;
  generatedAt: Date;
  auditRows: AiUsageAuditRow[];
  households: HouseholdLookup[];
  memberships: Array<{ userId: string; householdId: string }>;
}): AiUsageReport {
  const userToHousehold = buildUserHouseholdMap(
    input.households,
    input.memberships,
  );
  const householdById = new Map(
    input.households.map((household) => [household.id, household]),
  );

  const aggregates = new Map<string, MutableHouseholdAgg>();
  const platformByTask = emptyTaskCounts();
  const platformByModel: Record<string, number> = {};
  const platformFailuresByTask = emptyTaskCounts();
  const platformByErrorKind: Record<string, number> = {};
  const platformByKeySource = emptyKeySourceCounts();
  const platformTelemetry: AiUsageTelemetryFields[] = [];
  const dailyByDay = new Map<string, AiUsageDailyRow>();
  let unmappedMessages = 0;
  let unmappedCredits = 0;
  let unmappedModelCost = 0;
  let platformFailures = 0;
  let platformSoftFails = 0;

  for (const row of input.auditRows) {
    if (!row.userId) continue;

    const action = row.action ?? "ai_chat";
    const day = utcDayKey(row.createdAt);
    const daily =
      dailyByDay.get(day) ??
      ({
        day,
        messages: 0,
        estimatedCredits: 0,
        failures: 0,
      } satisfies AiUsageDailyRow);

    if (action === "ai_chat_failed") {
      const failure = parseAiFailureMetadata(row.metadata);
      platformFailures += 1;
      platformFailuresByTask[failure.task] += 1;
      platformByErrorKind[failure.errorKind] =
        (platformByErrorKind[failure.errorKind] ?? 0) + 1;
      daily.failures += 1;
      dailyByDay.set(day, daily);
      continue;
    }

    const parsed: AiUsageMetadataParsed = parseAiUsageMetadata(row.metadata);
    if (parsed.softFail) platformSoftFails += 1;
    platformByTask[parsed.task] += 1;
    platformByModel[parsed.model] = (platformByModel[parsed.model] ?? 0) + 1;
    bumpKeySource(platformByKeySource, parsed.telemetry.keySource);
    if (hasTelemetrySample(parsed.telemetry)) {
      platformTelemetry.push(parsed.telemetry);
    }

    daily.messages += 1;
    daily.estimatedCredits += parsed.estimatedCredits;
    dailyByDay.set(day, daily);

    const householdId = userToHousehold.get(row.userId);
    if (!householdId) {
      unmappedMessages += 1;
      unmappedCredits += parsed.estimatedCredits;
      unmappedModelCost += parsed.modelCostEstimateCredits;
      continue;
    }

    const existing = aggregates.get(householdId) ?? {
      householdId,
      messageCount: 0,
      estimatedCredits: 0,
      modelCostEstimateCredits: 0,
      byTask: emptyTaskCounts(),
      byModel: {},
      lastActivityAt: null,
    };

    existing.messageCount += 1;
    existing.estimatedCredits += parsed.estimatedCredits;
    existing.modelCostEstimateCredits += parsed.modelCostEstimateCredits;
    existing.byTask[parsed.task] += 1;
    existing.byModel[parsed.model] = (existing.byModel[parsed.model] ?? 0) + 1;
    if (
      !existing.lastActivityAt ||
      row.createdAt.getTime() > existing.lastActivityAt.getTime()
    ) {
      existing.lastActivityAt = row.createdAt;
    }

    aggregates.set(householdId, existing);
  }

  const householdRows: AiUsageHouseholdRow[] = [...aggregates.values()]
    .map((agg) => {
      const household = householdById.get(agg.householdId);
      return {
        householdId: agg.householdId,
        householdName: household?.name ?? "Unknown household",
        planId: household?.planId ?? null,
        ownerUserId: household?.ownerId ?? "",
        messageCount: agg.messageCount,
        estimatedCredits: agg.estimatedCredits,
        modelCostEstimateCredits: agg.modelCostEstimateCredits,
        byTask: agg.byTask,
        byModel: agg.byModel,
        lastActivityAt: agg.lastActivityAt?.toISOString() ?? null,
      };
    })
    .sort((a, b) => b.estimatedCredits - a.estimatedCredits);

  const mappedMessages = householdRows.reduce(
    (sum, row) => sum + row.messageCount,
    0,
  );
  const mappedCredits = householdRows.reduce(
    (sum, row) => sum + row.estimatedCredits,
    0,
  );
  const mappedModelCost = householdRows.reduce(
    (sum, row) => sum + row.modelCostEstimateCredits,
    0,
  );
  const successMessages = mappedMessages + unmappedMessages;
  const failureRate =
    successMessages + platformFailures > 0
      ? Math.round(
          (platformFailures / (successMessages + platformFailures)) * 1000,
        ) / 1000
      : null;

  const dailyRollup = [...dailyByDay.values()].sort((a, b) =>
    a.day.localeCompare(b.day),
  );

  return {
    generatedAt: input.generatedAt.toISOString(),
    windowDays: input.windowDays,
    platformGrokEnabled: input.platformGrokEnabled,
    totals: {
      households: householdRows.length,
      messages: successMessages,
      estimatedCredits: mappedCredits + unmappedCredits,
      modelCostEstimateCredits: mappedModelCost + unmappedModelCost,
      failures: platformFailures,
      failureRate,
      unmappedMessages,
      byTask: platformByTask,
      byModel: platformByModel,
      failuresByTask: platformFailuresByTask,
      byErrorKind: platformByErrorKind,
      byKeySource: platformByKeySource,
      promptTokens: sumTelemetryField(platformTelemetry, "promptTokens"),
      completionTokens: sumTelemetryField(
        platformTelemetry,
        "completionTokens",
      ),
      totalTokens: sumTelemetryField(platformTelemetry, "totalTokens"),
      avgLatencyMs: averageTelemetryLatency(platformTelemetry),
      telemetrySampleCount: platformTelemetry.length,
      softFails: platformSoftFails,
    },
    dailyRollup,
    households: householdRows,
  };
}
