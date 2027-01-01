import "server-only";

import { loadOverviewFactStates } from "@/lib/captain/ai/overview-insight-states";
import {
  formatOverviewDayMonth,
  formatOverviewFactNumber,
  formatOverviewMonth,
} from "@/lib/captain/ai/overview-insights-copy-shared";
import {
  overviewPhrasingAllowed,
  overviewPhrasingFingerprint,
  readOverviewPhrasing,
  scheduleOverviewPhrasing,
} from "@/lib/captain/ai/overview-insights-phrasing";
import {
  buildOverviewPhrasingItems,
  isOverviewPhrasingLocale,
} from "@/lib/captain/ai/overview-insights-prompt-shared";
import {
  buildOverviewFacts,
  type OverviewContractInput,
  type OverviewFactAnchor,
  type OverviewHoldingInput,
  type OverviewSpendBooking,
  overviewScopeKey,
} from "@/lib/captain/ai/overview-insights-shared";
import {
  newestOverviewDate,
  type OverviewInsightDisplay,
  type OverviewInsightsPayload,
} from "@/lib/captain/bridge/overview-insights-payload-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import { formatSignedMoney } from "@/lib/captain/core/formatters";
import {
  calendarDayYmdInTimeZone,
  calendarPeriodInTimeZone,
} from "@/lib/captain/profile/timezone-shared";
import type { EntitlementSnapshot } from "@/lib/entitlements/catalog-shared";
import { resolveHouseholdLedgerScope } from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import { logger } from "@/lib/logger";

export type OverviewInsightsLoaderInput = {
  userId: string;
  personFilter: HouseholdPersonFilter;
  locale: string;
  formatLocale: string;
  currency: string;
  entitlements: EntitlementSnapshot | null;
  period: { year: number; month: number; timeZone: string };
  availableAnchors: readonly OverviewFactAnchor[];
  budgetRows: readonly BudgetEntryRow[];
  /** Two-week expense rows, no payee. Omitted → week and pace facts stay off. */
  spendBookings?: readonly OverviewSpendBooking[];
  /** null when the contracts gate is off. */
  contracts: readonly OverviewContractInput[] | null;
  holdings: readonly OverviewHoldingInput[];
  activityDates: readonly (string | null | undefined)[];
  /** Localized built-in category label for a `budget.categories.*` slug. */
  categoryLabel: (slug: string) => string | null;
};

/**
 * Facts + state + (optional) phrased text for the Übersicht card. Uses only
 * data the page already loaded; adds the small state and cache reads. Any
 * failure → null (no card, no layout shift).
 */
export async function loadOverviewInsightsPayload(
  input: OverviewInsightsLoaderInput,
): Promise<OverviewInsightsPayload | null> {
  try {
    if (input.availableAnchors.length === 0) return null;
    const scope = await resolveHouseholdLedgerScope(
      input.userId,
      input.personFilter,
    );
    const filterUserIds = scope.filterUserIds;
    // Unknown / foreign `?person=` resolves to nobody: no facts, no cap key, no call.
    if (filterUserIds.length === 0) return null;
    const calendarToday = calendarPeriodInTimeZone(input.period.timeZone);
    const facts = buildOverviewFacts({
      personFilter: input.personFilter,
      today: { year: calendarToday.year, month: calendarToday.month },
      todayIso: calendarDayYmdInTimeZone(input.period.timeZone),
      availableAnchors: input.availableAnchors,
      budgetRows: input.budgetRows,
      spendBookings: input.spendBookings ?? [],
      scopeUserIds: filterUserIds,
      contractsEnabled: input.contracts != null,
      contracts: input.contracts ?? [],
      holdings: input.holdings,
    });
    if (facts.length === 0) return null;

    const scopeKey = overviewScopeKey(input.personFilter);
    const factIds = facts.map((fact) => fact.id);
    const fingerprint = overviewPhrasingFingerprint(factIds, input.locale);
    const numberOptions = {
      currency: input.currency,
      formatLocale: input.formatLocale,
    };

    const display: Record<string, OverviewInsightDisplay> = {};
    for (const fact of facts) {
      const entry: OverviewInsightDisplay = {
        number: formatOverviewFactNumber(fact, numberOptions),
      };
      if (
        fact.kind === "category_over_plan" ||
        fact.kind === "category_pace_soft_cap"
      ) {
        entry.category =
          fact.labels.customCategory ??
          (fact.labels.categoryKey
            ? (input.categoryLabel(fact.labels.categoryKey) ?? undefined)
            : undefined);
        if (fact.kind === "category_over_plan" && fact.period) {
          entry.month = formatOverviewMonth(fact.period, input.formatLocale);
        }
      }
      if (fact.kind === "week_spend_composition") {
        entry.category =
          fact.labels.customCategory ??
          (fact.labels.categoryKey
            ? (input.categoryLabel(fact.labels.categoryKey) ?? undefined)
            : undefined);
        entry.category2 =
          fact.labels.customCategory2 ??
          (fact.labels.categoryKey2
            ? (input.categoryLabel(fact.labels.categoryKey2) ?? undefined)
            : undefined);
        if (entry.category && fact.values.move != null) {
          entry.move = formatSignedMoney(
            fact.values.move,
            input.currency,
            input.formatLocale,
          );
        }
        if (entry.category2 && fact.values.move2 != null) {
          entry.move2 = formatSignedMoney(
            fact.values.move2,
            input.currency,
            input.formatLocale,
          );
        }
      }
      if (fact.labels.positionName) {
        entry.positionName = fact.labels.positionName;
      }
      display[fact.id] = entry;
    }

    const states = await loadOverviewFactStates(
      input.userId,
      scopeKey,
      factIds,
    );

    if (isOverviewPhrasingLocale(input.locale)) {
      const allowed = await overviewPhrasingAllowed({
        actorUserId: input.userId,
        locale: input.locale,
        entitlements: input.entitlements,
        filterUserIds,
      });
      if (allowed) {
        const items = buildOverviewPhrasingItems(facts, {
          ...numberOptions,
          builtInCategoryLabel: input.categoryLabel,
        });
        if (items.length > 0) {
          const { phrased, attemptFresh } = await readOverviewPhrasing({
            userId: input.userId,
            scopeKey,
            fingerprint,
            items,
          });
          if (phrased) {
            for (const [id, text] of Object.entries(phrased)) {
              const entry = display[id];
              if (entry) entry.phrased = text;
            }
          } else if (!attemptFresh) {
            const locale = input.locale;
            // Never blocks render; the DB claim inside enforces the 24 h cap.
            scheduleOverviewPhrasing({
              userId: input.userId,
              scopeKey,
              locale,
              fingerprint,
              items,
              filterUserIds,
            });
          }
        }
      }
    }

    return {
      scopeKey,
      facts,
      states,
      display,
      fingerprint,
      freshness: formatOverviewDayMonth(
        newestOverviewDate(input.activityDates),
        input.formatLocale,
      ),
      anchorOrder: [...input.availableAnchors],
      timeZone: input.period.timeZone,
      nowMs: Date.now(),
    };
  } catch (error) {
    logger.warn("overview_insights.load_failed", {
      error: error instanceof Error ? error.name : "unknown",
    });
    return null;
  }
}
