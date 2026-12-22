import "server-only";

import { getBridgePageData } from "@/lib/captain/bridge";
import { getBridgeMonthlyRecapSnapshot } from "@/lib/captain/bridge/bridge-monthly-recap";
import {
  type AskWestaraRecapDriver,
  buildAskWestaraRecapDrivers,
} from "@/lib/captain/bridge/bridge-monthly-recap-shared";
import { getCaptainProfile } from "@/lib/captain/profile";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";
import { resolveRequestLocale } from "@/lib/i18n/resolve-locale";

export type AskWestaraRecapPayload = {
  year: number;
  month: number;
  monthLabel: string;
  drivers: AskWestaraRecapDriver[];
};

/** Compute-first Ask recap for the current household ledger scope. No model. */
export async function getAskWestaraRecap(
  userId: string,
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<AskWestaraRecapPayload> {
  const bridge = await getBridgePageData(userId, personFilter);
  const recap = await getBridgeMonthlyRecapSnapshot(
    userId,
    undefined,
    personFilter,
    { bridge },
  );
  const [formatLocale, profile] = await Promise.all([
    resolveRequestLocale().then(formatLocaleForUiLocale),
    getCaptainProfile(userId),
  ]);
  return {
    year: recap.year,
    month: recap.month,
    monthLabel: recap.monthLabel,
    drivers: buildAskWestaraRecapDrivers({
      recap,
      dayDriverSymbols: recap.dayDriverSymbols,
      formatLocale,
      currency: profile.baseCurrency,
    }),
  };
}
