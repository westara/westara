/**
 * Public rows for `list_savings_goals`.
 *
 * A goal is the Sparziele card: name, target, current amount, target date,
 * and the monthly amount still needed. Current amount is the sum of linked
 * pot balances in the home currency, the same sum the ring uses. Westara
 * does not move money. There is no auto-invest figure.
 *
 * Own and joint pots only. A goal that also links another member's private
 * pot is omitted, so the current amount is never a partial sum. A goal with
 * no pots is the writer's own unfinished goal. A name that would reveal a
 * special category is replaced. The amounts stay. Joint names stay replaced.
 */

import { redactIbanLikeTokens } from "@/lib/captain/ai/ai-tools-redact-shared";
import {
  type SavingsGoalStatus,
  savingsGoalProgress,
} from "@/lib/captain/budget/savings-goals-shared";
import {
  mcpTextHitsArt9,
  roundMcpAmount,
} from "@/lib/captain/mcp/mcp-art9-mask-shared";
import {
  type McpHouseholdBookingScope,
  mcpHouseholdAccountVisible,
} from "@/lib/captain/mcp/mcp-data-filters";
import { normalizeAccountAttribution } from "@/lib/household/attribution-shared";

/** Name used when the stored title would reveal a special category. */
export const MCP_SAVINGS_GOAL_MASKED_NAME = "Goal";

const NAME_MAX = 80;

/** One linked pot before the public projection. The account name is not here. */
export type McpSavingsGoalPotSource = {
  id: string;
  userId: string;
  householdId: string | null;
  attribution: string;
  /** Home-currency balance the Sparziele ring uses. Null when unknown. */
  balance: number | null;
};

/**
 * One goal before the public projection.
 *
 * `pots` follows link order. A `null` pot is an account the token's books
 * do not contain. That drops the whole goal.
 */
export type McpSavingsGoalSource = {
  id: string;
  /** Captain who created the goal. */
  userId: string;
  name: string;
  targetAmount: number;
  currency: string;
  targetDate: string | null;
  pots: readonly (McpSavingsGoalPotSource | null)[];
};

export type McpSavingsGoalPublic = {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  currency: string;
  targetDate: string | null;
  /**
   * Remaining gap divided by whole months until the target date, rounded up
   * to the next whole unit. Not a recorded transfer. Null when the pace
   * would not match the Sparziele page, or the balance is incomplete.
   */
  monthlyContribution: number | null;
  status: SavingsGoalStatus;
  /** True when the current amount is not the full ring. */
  balanceIncomplete: boolean;
};

export type McpSavingsGoalsProjection = {
  goals: McpSavingsGoalPublic[];
  truncated: boolean;
  /** Shown goals, including rows past the cap. */
  total: number;
};

function publicCurrency(value: string): string {
  const code = value.trim().toUpperCase();
  return /^[A-Z]{3}$/.test(code) ? code : "EUR";
}

function goalOwnedByActor(
  goal: McpSavingsGoalSource,
  pots: readonly McpSavingsGoalPotSource[],
  actorUserId: string,
): boolean {
  if (pots.length === 0) return goal.userId === actorUserId;
  return pots.every((pot) => {
    if (pot.userId !== actorUserId) return false;
    const attribution = normalizeAccountAttribution(pot.attribution);
    return attribution === "mine" || attribution === "unassigned";
  });
}

/**
 * Goal title. An Art. 9 hit stays masked unless this token's consent is on
 * and every pot is the holder's own. Joint stays masked.
 */
export function mcpSavingsGoalPublicName(input: {
  name: string;
  ownedByActor: boolean;
  unmaskOwn: boolean;
}): string {
  const cleaned = redactIbanLikeTokens(input.name)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, NAME_MAX);
  if (!cleaned) return MCP_SAVINGS_GOAL_MASKED_NAME;
  if (!mcpTextHitsArt9(cleaned)) return cleaned;
  if (input.unmaskOwn && input.ownedByActor) return cleaned;
  return MCP_SAVINGS_GOAL_MASKED_NAME;
}

function visiblePots(
  goal: McpSavingsGoalSource,
  scope: McpHouseholdBookingScope,
): readonly McpSavingsGoalPotSource[] | null {
  if (goal.pots.some((pot) => pot == null)) return null;
  const pots = goal.pots.filter(
    (pot): pot is McpSavingsGoalPotSource => pot != null,
  );
  if (pots.length === 0) {
    return goal.userId === scope.actorUserId ? pots : null;
  }
  const visible = pots.every((pot) =>
    mcpHouseholdAccountVisible(
      {
        id: pot.id,
        userId: pot.userId,
        householdId: pot.householdId,
        attribution: pot.attribution,
      },
      scope,
    ),
  );
  return visible ? pots : null;
}

function projectGoal(
  goal: McpSavingsGoalSource,
  pots: readonly McpSavingsGoalPotSource[],
  input: {
    scope: McpHouseholdBookingScope;
    homeCurrency: string;
    today: string;
    unmaskOwn: boolean;
  },
): McpSavingsGoalPublic {
  const currency = publicCurrency(goal.currency);
  const sameCurrency = currency === input.homeCurrency;
  let current = 0;
  let balanceIncomplete = !sameCurrency;
  if (sameCurrency) {
    for (const pot of pots) {
      if (pot.balance == null || !Number.isFinite(pot.balance)) {
        balanceIncomplete = true;
        continue;
      }
      current += pot.balance;
    }
    current = roundMcpAmount(current);
  }
  const target = roundMcpAmount(goal.targetAmount);
  const progress = savingsGoalProgress({
    current,
    target,
    today: input.today,
    targetDate: goal.targetDate,
  });
  return {
    id: goal.id,
    name: mcpSavingsGoalPublicName({
      name: goal.name,
      ownedByActor: goalOwnedByActor(goal, pots, input.scope.actorUserId),
      unmaskOwn: input.unmaskOwn,
    }),
    targetAmount: target,
    currentAmount: current,
    currency,
    targetDate: goal.targetDate,
    monthlyContribution: balanceIncomplete ? null : progress.perMonth,
    status: progress.status,
    balanceIncomplete,
  };
}

/**
 * `list_savings_goals`. Partner-private pots drop the goal. Masked names
 * stay in the list. The cap counts shown goals.
 */
export function projectMcpSavingsGoals(input: {
  scope: McpHouseholdBookingScope;
  goals: readonly McpSavingsGoalSource[];
  homeCurrency: string;
  today: string;
  unmaskOwn: boolean;
  limit: number;
}): McpSavingsGoalsProjection {
  const homeCurrency = publicCurrency(input.homeCurrency);
  const shown: McpSavingsGoalPublic[] = [];
  for (const goal of input.goals) {
    const pots = visiblePots(goal, input.scope);
    if (!pots) continue;
    shown.push(
      projectGoal(goal, pots, {
        scope: input.scope,
        homeCurrency,
        today: input.today,
        unmaskOwn: input.unmaskOwn,
      }),
    );
  }
  const total = shown.length;
  const limit = Math.max(0, input.limit);
  if (total <= limit) return { goals: shown, truncated: false, total };
  return { goals: shown.slice(0, limit), truncated: true, total };
}
