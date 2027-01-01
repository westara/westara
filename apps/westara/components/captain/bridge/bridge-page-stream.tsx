import { BridgeAccountCard } from "@/components/captain/bridge/bridge-account-card";
import {
  BridgeGoalEmptyCard,
  BridgeGoalMonitor,
} from "@/components/captain/bridge/bridge-goal-monitor";
import { OverviewInsightLine } from "@/components/captain/bridge/overview-insight-line";
import { OverviewInsightsAiFooter } from "@/components/captain/bridge/overview-insights-ai-footer";
import { OverviewInsightsSeed } from "@/components/captain/bridge/overview-insights-seed";
import type { OverviewFactAnchor } from "@/lib/captain/ai/overview-insights-shared";
import type {
  BridgeAccountCardModel,
  BridgeAccountSummaryId,
} from "@/lib/captain/bridge/bridge-account-card-shared";
import type { IlliquidLoanTip } from "@/lib/captain/bridge/bridge-illiquid-loan-tip-shared";
import type { StandaloneLoanTip } from "@/lib/captain/bridge/bridge-standalone-loan-tip-shared";
import type { OverviewInsightsPayload } from "@/lib/captain/bridge/overview-insights-payload-shared";
import { loadCashOverview } from "@/lib/captain/budget/budget-cash-wallet";
import type { SavingsGoalCard } from "@/lib/captain/budget/savings-goals-shared";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

type BridgeLoanDetail = {
  loanTips: Partial<Record<BridgeAccountSummaryId, IlliquidLoanTip>>;
  financingTip: StandaloneLoanTip | null;
};

type AccountCashRow = {
  actorUserId: string;
  walletsOnly: boolean;
  comingEnabled: boolean;
};

/** One B1 line under a number. Two anchors stack. */
export function OverviewInsightLinesSlot({ lines }: { lines: number }) {
  if (lines <= 0) return null;
  return (
    <div
      className="overview-insight-line-slot"
      data-lines={lines}
      aria-hidden="true"
    />
  );
}

export function BridgeAccountCardSlot({ rows }: { rows: number }) {
  return (
    <div
      className="bridge-account-card-slot"
      style={{ ["--bridge-account-rows" as string]: String(rows) }}
      aria-hidden="true"
    />
  );
}

export function BridgeGoalMonitorSlot() {
  return <div className="bridge-goal-monitor-slot" aria-hidden="true" />;
}

export function bridgeAccountCardSlotRows(
  model: BridgeAccountCardModel,
): number {
  return model.groups.reduce((sum, group) => sum + group.rows.length, 0);
}

export async function BridgeStreamInsightsSeed({
  promise,
}: {
  promise: Promise<OverviewInsightsPayload | null>;
}) {
  const payload = await promise;
  if (!payload) return null;
  return <OverviewInsightsSeed payload={payload} />;
}

export async function BridgeStreamInsightLines({
  promise,
  anchors,
}: {
  promise: Promise<OverviewInsightsPayload | null>;
  anchors: readonly OverviewFactAnchor[];
}) {
  const payload = await promise;
  return (
    <div
      className="overview-insight-line-slot"
      data-lines={Math.max(1, anchors.length)}
    >
      {payload
        ? anchors.map((anchor) => (
            <OverviewInsightLine
              key={anchor}
              payload={payload}
              anchor={anchor}
            />
          ))
        : null}
    </div>
  );
}

export async function BridgeStreamInsightsFooter({
  promise,
}: {
  promise: Promise<OverviewInsightsPayload | null>;
}) {
  const payload = await promise;
  if (!payload) return null;
  return <OverviewInsightsAiFooter payload={payload} />;
}

export async function BridgeStreamAccountCard({
  promise,
  model,
  person,
  cashRow,
  bitcoinWatchOnly,
}: {
  promise: Promise<BridgeLoanDetail>;
  model: BridgeAccountCardModel;
  person: string | null;
  cashRow: AccountCashRow;
  bitcoinWatchOnly: boolean;
}) {
  const detail = await promise;
  const rows = bridgeAccountCardSlotRows(model);
  return (
    <div
      className="bridge-account-card-slot"
      style={{ ["--bridge-account-rows" as string]: String(rows) }}
    >
      <BridgeAccountCard
        model={model}
        loanTips={detail.loanTips}
        financingTip={detail.financingTip}
        person={person}
        cashRow={cashRow}
        bitcoinWatchOnly={bitcoinWatchOnly}
      />
    </div>
  );
}

/**
 * Negative-wallet hint under Allokation. The gold figure does not need this read.
 */
export async function BridgeStreamCashNegativeHint({
  userId,
  personFilter,
  label,
}: {
  userId: string;
  personFilter: HouseholdPersonFilter;
  label: string;
}) {
  const negative = await loadCashOverview(userId, personFilter)
    .then((cash) => cash.wallets.some((wallet) => wallet.balance < 0))
    .catch(() => false);
  if (!negative) return null;
  return (
    <p
      className="mt-2 text-xs text-muted-foreground"
      data-cash-allocation-negative
    >
      {label}
    </p>
  );
}

export async function BridgeStreamGoals({
  promise,
  person,
  variant = "rings",
  emptyCard = true,
}: {
  promise: Promise<readonly SavingsGoalCard[]>;
  person: string | null;
  /** `card` on the Haushalt dashboard: ring rows in their own card. */
  variant?: "rings" | "card";
  /**
   * The „Sparziel anlegen“ card when there are no goals. Off while the page
   * has nothing yet: one first step there, not two (2026-12-22).
   */
  emptyCard?: boolean;
}) {
  const goals = await promise;
  if (goals.length === 0) {
    // Haushalt: a first step instead of an empty column (2026-12-21).
    return variant === "card" && emptyCard ? (
      <div className="bridge-goal-monitor-slot">
        <BridgeGoalEmptyCard person={person} />
      </div>
    ) : (
      <BridgeGoalMonitorSlot />
    );
  }
  return (
    <div className="bridge-goal-monitor-slot">
      <BridgeGoalMonitor goals={goals} person={person} variant={variant} />
    </div>
  );
}
